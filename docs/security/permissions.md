# Capability registry v2

OCI permission changes stop/remove/recreate the platform-owned container so old
mounts/network grants cannot survive a restart. Persistent app-data is retained;
ephemeral container filesystem changes are not persistent application data.

Runtime-type or backend-presence changes require explicit uninstall/reinstall
with data retention; an in-place update cannot leave an old enabled native unit
behind when switching execution models. Same-runtime signed releases use the
normal health-check/rollback pipeline.

Authentication identifies a user. Authorization applies role policy. Application
grants bound app API capabilities. All three are required: hiding a button is not
security. Admins manage apps/trust/grants. Standard users remain read-only
for ordinary platform management and Shared storage. The UC-113 family
contract adds a narrowly scoped exception for eligible household members:
the existing Files app may request `files.family` through normal package
consent; Core confirms explicit household membership and Files separately
confirms the individual folder access. Membership alone shares nothing.
Settings enrollment/exclusion belongs to Core administration, not the Files
folder owner or a global role change. No general writable standard-user
capability follows from the family contract.

The manifest requests permissions; installation confirmation grants them. Requests
are human-labelled with risk/category metadata in @usecloud/manifest. Risk is UX,
not enforcement. The server checks declared method/path, persisted grant, role,
installed state, key revocation and a derived private socket target.

storage.shared.read/write describe platform storage, not a Files screen. Write
requires read. Revoking read also removes write. Revocation is persisted before
runtime reconfiguration; gateway denial is immediate. Native services restart
to remove supplementary groups/read-write mounts. If supervision fails, the UI
reports recovery required rather than silently restoring a grant.

Updates require explicit consent. New requests are shown before approval;
previously revoked requests stay revoked. Publisher changes and verified→unsigned
or unknown-key downgrades are rejected; reinstall is a deliberate separate action.

Docker manage grants root-equivalent daemon access. Docker read alone does not
grant Docker group membership. Network family limits are not LAN-only firewalling;
media capabilities remain reserved until a matching resource broker exists.


## Family Files (conditional UC-113)

Family access is distinct from Shared storage and from app installation:
a compatible Core, granted family capability, confirmed active membership,
and separately qualified private family catalog/root are required. The
folder owner may explicitly grant View or Edit to a picker-confirmed member,
change or revoke that grant. View downloads attachments; Edit also adds new
files/folders. Overwrite, permanent deletion and onward sharing are not
offered. Exclusion ends family eligibility; no automatic transfer/deletion
of documents. Re-enrolling the same existing account is intended to restore
its own documents while earlier incoming/outgoing grants stay inactive.
A new/deleted-account replacement does not inherit old personal documents.
Previously begun operations may complete; subsequent requests use current
confirmed access. No user-facing promise of instant cancellation.

See [Files foundation](../../apps/files/FAMILY-FOUNDATION.md). The package
and synthetic evidence do not qualify actual private-root, PostgreSQL,
Debian/systemd or Backup operation; runtime remains blocked pending those
gates. Existing app grant/update consent and publisher checks are unchanged.
