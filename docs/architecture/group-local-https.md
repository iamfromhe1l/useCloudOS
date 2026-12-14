# Private group network and optional LAN HTTPS

[Immich v3.4.2](immich-release-preview.md) uses a private service group.
Only the owner can opt into access from home devices. The default is off.
This checkpoint compares proposed flows and observed evidence in the existing
group planner. No production route, listener, DNS record, permission, firewall
rule, runtime adapter or Open action exists.

## Boundaries

- The platform must take a reviewed candidate and its archive digest from
  the same verification transaction. PlanNetwork checks identity shape and
  membership only. The platform must supply an installation generation unique
  across all apps, replace it on reinstall, and bind evidence to the current
  revision. No package field can select the generation or request a URL.
- AllowsTCP models only connections from immich-server to database on 5432,
  redis on 6379 and immich-machine-learning on 3003 within that instance.
  ML connectivity does not add an ordering dependency. Require private DNS
  scoped to those members, deny all other destinations and protocols by
  default, including the host, peers, LAN and Internet. Offline model
  provisioning remains unresolved. A shared Docker bridge is insufficient.
- ReviewHTTPS compares one accepted connection against current evidence.
  The proposed origin is https://app-GENERATION.home.arpa/ on a dedicated
  local listener. GENERATION is the 32-digit lowercase hexadecimal instance
  generation. This is a naming proposal only. Limit the first test to a
  single verified RFC1918 IPv4 subnet with a direct peer and exact TLS SNI
  and HTTP authority. IPv6, VPNs and forwarding proxies are unsupported.
  Never derive network membership from headers. A private IP alone cannot
  establish LAN isolation. Require independent interface, DNS, TLS and
  ingress verification including absence of NAT relays or public forwarding.
- The only candidate destination is the identified frontend on internal
  port 2283. Never publish it directly. Require protected first-admin
  enrollment before general LAN access. Use Immich login, host-only cookies
  and no Core identity headers, tokens, SSO or Family access.
- The Manager and platform owner must recheck grants, complete registry
  state, actual ownership, path aliases, mount boundaries and locality at
  use time. [Placement](group-data-ownership.md) remains lexical. Require
  current per-member health and a running record. Never persist a positive
  comparison as authority. Discard stale observations on transitions.
  Platform observations in the tests are synthetic and cannot prove live
  isolation, certificate trust, enrollment or physical placement.

## Future acceptance on an authorized disposable host

1. Verify default-off after install and reboot. From two instances with
   identical service names, prove the three allowed flows and deny reverse,
   cross-instance, host, Family, external DNS and Internet traffic. Confirm
   no host mappings for application or dependency ports.
2. Explicitly enable after protected enrollment. From desktop and phone
   on home Wi-Fi verify local resolution, a trusted certificate without
   overrides, login at the root, mobile discovery, WebSockets, upload and
   retrieval of a disposable photo. Check no Core session crosses origins.
3. Repeat with cellular data, guest Wi-Fi, IPv6, a foreign Host, invalid
   certificate and forged forwarding headers. Expect no application access.
   Inspect router forwarding and public DNS independently.
4. Disable during a live session. Close existing streams, withdraw discovery
   and listener access, and verify cached DNS and direct connections fail.
   Repeat for health loss, grant revocation, stop, expired trust and reinstall.
   Preserve all three data areas. A reinstall must not inherit opt-in.
5. Record device, network and failure evidence before enabling Open. These
   checks do not establish original presence or a recoverable backup.

Offline coverage uses TestNetworkRequiresReviewedMembers and
TestImmichPrivateNetworkLifecycle with a test-signed archive, Core HTTP
recorder, Manager and injected observations. The latter checks withdrawal
of a proposed route, not termination of a live socket.
