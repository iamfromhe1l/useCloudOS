package groupcandidate

import (
	"encoding/hex"
	"errors"
	"net/netip"

	"usecloudos/backend/internal/registry"
)

// Instance identifies a platform-owned installation generation. Never reuse
// it across reinstallations or take it from YAML, headers or a client.
type Instance struct {
	App, Version, Digest string
	Generation           [16]byte
}

type Member struct {
	Instance Instance
	Service  string
}

// PrivateServices supplies reviewed TCP destinations, independently of
// startup ordering. Only the frontend can initiate these connections.
type PrivateServices struct {
	Queue                              string
	QueuePort, DatabasePort, ModelPort uint16
}

type NetworkPlan struct {
	frontend     string
	instance     Instance
	data         DataPlan
	order        GroupPlan
	frontendPort uint16
	ports        map[string]uint16
}

func (c GroupCandidate) PlanNetwork(i Instance, owners DataOwners, private PrivateServices) (NetworkPlan, error) {
	data, err := c.PlanData(owners)
	if err != nil {
		return NetworkPlan{}, err
	}
	if !data.MatchesInstance(i) {
		return NetworkPlan{}, errors.New("invalid installation identity")
	}
	order, err := c.Plan()
	if err != nil {
		return NetworkPlan{}, err
	}
	ports := map[string]uint16{owners.Postgres: private.DatabasePort, owners.ModelCache: private.ModelPort, private.Queue: private.QueuePort}
	if len(ports) != 3 || len(order.Start) != 4 {
		return NetworkPlan{}, errors.New("expected three distinct private services")
	}
	p := NetworkPlan{frontend: owners.Media, instance: i, data: data, order: order, ports: ports}
	for _, s := range c.Runtime.Group.Services {
		if s.ID == owners.Media {
			p.frontendPort = uint16(*s.InternalPort)
		} else if ports[s.ID] == 0 {
			return NetworkPlan{}, errors.New("unmapped private service")
		}
	}
	return p, nil
}

// AllowsTCP models new connections, not replies. Both identities must be
// resolved by the platform from the actual workload, never from DNS alone.
func (p NetworkPlan) AllowsTCP(from, to Member, port uint16) bool {
	return port != 0 && from.Instance == p.instance && to.Instance == p.instance && from.Service == p.frontend && p.ports[to.Service] == port
}

// Hostname is a proposed local DNS label, not a DNS registration.
func (p NetworkPlan) Hostname() string {
	if p.frontendPort == 0 {
		return ""
	}
	return "app-" + hex.EncodeToString(p.instance.Generation[:]) + ".home.arpa"
}

// LocalHTTPS describes current platform observations, not stored permissions.
// DedicatedListener includes exclusive DNS, interface binding and no relay,
// forwarding, public ingress or shared Core origin. No wildcard trust.
type LocalHTTPS struct {
	Instance                                            Instance
	Enabled, DedicatedListener, CertificateVerified     bool
	IsolationVerified, PlacementVerified, AdminEnrolled bool
	LAN                                                 netip.Prefix
	Listener                                            netip.Addr
}

// LocalRoute is a comparison result only. There is no URL, proxy, grant,
// identity propagation or listener here. The app owns authentication at /.
type LocalRoute struct {
	Frontend Member
	Port     uint16
}

// DirectTLS describes the accepted socket and TLS handshake. Never populate
// Peer or Local from forwarding headers or a URL supplied by the app.
type DirectTLS struct {
	Peer              netip.Addr
	Local             netip.AddrPort
	HandshakeComplete bool
	SNI, Host         string
}

// CheckLANHost applies the same subnet and usable-address requirements
// to the owner selection and each observed listener or direct peer.
func CheckLANHost(lan netip.Prefix, ip netip.Addr) error {
	if !lan.IsValid() || lan.Masked() != lan || !lan.Addr().Is4() || lan.Bits() > 30 {
		return errors.New("unsupported LAN")
	}
	// Require the entire prefix inside RFC1918, excluding network and broadcast.
	last := lan.Addr().As4()
	for n := lan.Bits(); n < 32; n++ {
		last[n/8] |= 1 << (7 - n%8)
	}
	broadcast := netip.AddrFrom4(last)
	if !lan.Addr().IsPrivate() || !broadcast.IsPrivate() {
		return errors.New("non-private or relayed connection")
	}
	if !lan.Contains(ip) || ip == lan.Addr() || ip == broadcast {
		return errors.New("outside verified LAN")
	}
	return nil
}

// ReviewHTTPS compares one direct TLS connection with a fresh snapshot.
// The platform supplies groupreview.Publisher for the verified archive.
// Never cache a positive result. Any missing evidence withdraws the route.
func (p NetworkPlan) ReviewHTTPS(site LocalHTTPS, conn DirectTLS, observed map[Member]ServiceObservation, roots DataRoots, rows []registry.Application, retained DataIdentity, checkPublisher func(registry.Application) error) (LocalRoute, error) {
	if p.data.instance != (Instance{}) {
		return LocalRoute{}, errors.New("managed area evidence required")
	}
	return p.reviewHTTPS(site, conn, observed, roots, rows, retained, checkPublisher)
}

func (p NetworkPlan) reviewHTTPS(site LocalHTTPS, conn DirectTLS, observed map[Member]ServiceObservation, roots DataRoots, rows []registry.Application, retained DataIdentity, checkPublisher func(registry.Application) error) (LocalRoute, error) {
	deny := func(reason string) (LocalRoute, error) { return LocalRoute{}, errors.New(reason) }
	if p.frontendPort == 0 || site.Instance != p.instance || !site.Enabled || !site.DedicatedListener || !site.CertificateVerified || !site.IsolationVerified || !site.PlacementVerified || !site.AdminEnrolled {
		return deny("local HTTPS disabled or unverified")
	}
	if !conn.HandshakeComplete || conn.Local.Port() != 443 || conn.Local.Addr() != site.Listener {
		return deny("unverified TLS listener")
	}
	peer, sni, host := conn.Peer, conn.SNI, conn.Host
	if sni != p.Hostname() || host != sni && host != sni+":443" {
		return deny("wrong HTTPS origin")
	}
	for _, ip := range []netip.Addr{site.Listener, peer} {
		if err := CheckLANHost(site.LAN, ip); err != nil {
			return LocalRoute{}, err
		}
	}
	if peer == site.Listener {
		return deny("non-private or relayed connection")
	}
	live := make(map[string]ServiceObservation, len(p.order.Start))
	for _, id := range p.order.Start {
		live[id] = observed[Member{p.instance, id}]
	}
	if len(observed) != len(p.order.Start) || p.order.Observe(live).State != "ready" {
		return deny("group not ready")
	}
	identity, err := p.data.CheckPlacement(roots, rows)
	if err != nil || retained.CheckContinuity(identity) != nil {
		return deny("placement unavailable or changed")
	}
	for _, row := range rows {
		if row.Manifest.Metadata.ID != p.instance.App {
			continue
		}
		if row.Digest != p.instance.Digest || row.Status != "running" {
			return deny("inactive or changed registration")
		}
		if checkPublisher == nil || checkPublisher(row) != nil {
			return deny("publisher trust not confirmed")
		}
		return LocalRoute{Member{p.instance, p.frontend}, p.frontendPort}, nil
	}
	return deny("missing registration")
}

// MatchesInstance requires the exact installation for a bound plan.
// Unbound plans check identity shape only. Neither check proves trust.
func (data DataPlan) MatchesInstance(i Instance) bool {
	if data.instance != (Instance{}) {
		return data.instance == i
	}
	if len(i.Digest) != 64 {
		return false
	}
	digest, err := hex.DecodeString(i.Digest)
	if err != nil || hex.EncodeToString(digest) != i.Digest || i.Generation == [16]byte{} || i.App != data.app || i.Version != data.version {
		return false
	}
	return data.app != "" && data.version != ""
}
