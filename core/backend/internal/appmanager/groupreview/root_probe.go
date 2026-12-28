package groupreview

import (
	"net"
	"net/http"
	"net/netip"
	"net/url"
	"regexp"
	"strings"

	g "usecloudos/backend/internal/manifest/groupcandidate"
)

// Deliberately narrow canonical Core origin profile: HTTPS and ASCII DNS
// labels, without port overrides or parent/child host overlap. No resolution.
var dnsLabel = regexp.MustCompile("^[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?$")

func separateCore(origin, app string) bool {
	host, ok := strings.CutPrefix(origin, "https://")
	if !ok || len(host) > 253 || host == app || strings.HasSuffix(app, "."+host) || strings.HasSuffix(host, "."+app) {
		return false
	}
	for _, label := range strings.Split(host, ".") {
		if !dnsLabel.MatchString(label) {
			return false
		}
	}
	return true
}

// Only a minimal anonymous HTTP/1.1 probe at the exact origin root is
// modelled. Compare both the wire target and its parsed representation.
// Never normalize or echo a target, read a body, or copy headers.
func rootProbe(r *http.Request, host string) (g.DirectTLS, bool) {
	var none g.DirectTLS
	if host == "" || r.Proto != "HTTP/1.1" || r.ProtoMajor != 1 || r.ProtoMinor != 1 ||
		(r.Method != http.MethodGet && r.Method != http.MethodHead) ||
		r.RequestURI != "/" || r.URL == nil || *r.URL != (url.URL{Path: "/"}) ||
		(r.Host != host && r.Host != host+":443") {
		return none, false
	}
	if r.ContentLength != 0 || (r.Body != nil && r.Body != http.NoBody) || r.GetBody != nil ||
		len(r.TransferEncoding) != 0 || len(r.Trailer) != 0 || len(r.Header) > 1 ||
		r.Form != nil || r.PostForm != nil || r.MultipartForm != nil || r.Response != nil {
		return none, false
	}
	for name, values := range r.Header {
		if name != "Accept" || len(values) != 1 || (values[0] != "text/html" && values[0] != "*/*") {
			return none, false
		}
	}
	if r.TLS == nil || !r.TLS.HandshakeComplete || r.TLS.ServerName != host || len(r.TLS.PeerCertificates) != 0 ||
		(r.TLS.NegotiatedProtocol != "" && r.TLS.NegotiatedProtocol != "http/1.1") {
		return none, false
	}
	peer, err := netip.ParseAddrPort(r.RemoteAddr)
	local, ok := r.Context().Value(http.LocalAddrContextKey).(*net.TCPAddr)
	if err != nil || peer.String() != r.RemoteAddr || !peer.Addr().Is4() || peer.Port() == 0 || !ok || local == nil || local.Port != 443 || local.Zone != "" {
		return none, false
	}
	ip, ok := netip.AddrFromSlice(local.IP)
	if !ok || !ip.Is4() {
		return none, false
	}
	return g.DirectTLS{Peer: peer.Addr(), Local: netip.AddrPortFrom(ip, 443), HandshakeComplete: true, SNI: r.TLS.ServerName, Host: r.Host}, true
}
