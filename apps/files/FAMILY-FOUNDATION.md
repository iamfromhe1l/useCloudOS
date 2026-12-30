# UC-113 — Family Files foundation checkpoint

**Initial checkpoint: integration boundary blocked.** Reviewed
against `b38de7cc73bf9b41ca9d51fbfae995adf36851c1`. This is a domain
contract and dependency record for the coordinated family-space milestone,
not a new API, operational implementation, or security qualification.

## Existing contract

- Core authenticates users and provides a stable principal ID to the
  Files service through its existing authenticated gateway. The Files
  domain must use that identity, not a client-supplied name or an
  independent user database.
- The current [capability policy](../../docs/security/permissions.md)
  deliberately limits standard users to read-only access; the gateway
  enforces role policy and the installed app's manifest/grants before
  forwarding a request. Files additionally checks the existing grants.
  App-level ownership alone cannot make a standard user's write operation
  available under this contract.
- The current [shared storage boundary](../../docs/security/filesystem.md)
  is one platform-selected shared root, not individual user storage or
  folder ACL isolation. Existing Shared storage and its behavior must
  remain unchanged; no automatic movement or reinterpretation of files.
- Core owns platform identity; Files owns its domain data. The native
  runtime provisions app-private data separately from the shared root
  ([data contract](../../docs/architecture/data.md)). No separate,
  durability-qualified family data root or member-selection contract is
  documented for Files. Source review did not establish an existing
  supported list of eligible members that Files can consume.

## Product contract for the coordinated implementation

These are expected user-visible semantics, not an API promise:

| Surface        | Confirmed behavior needed                                                                                                                                                 |
| -------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| My files       | Per-user private space; only the owner and explicitly granted recipients of a particular folder receive the applicable visibility.                                        |
| Shared with me | Only explicitly granted folders appear. No implicit access to siblings, other private spaces, or Shared storage changes.                                                  |
| Folder sharing | The folder owner selects an existing eligible member and grants View or Edit, changes that grant, or revokes it. A recipient cannot grant onward access. No public links. |
| View           | Listing and ordinary reading/preview/download of the granted folder contents.                                                                                             |
| Edit           | View plus addition of files, creation of folders and supported ordinary edits within the grant. Permanent deletion of another person's files remains owner-only.          |
| Revocation     | No continued access based solely on previously rendered UI; current confirmed domain access is authoritative.                                                             |
| Unknown state  | No inferred ownership, share, permission or member identity. Show unavailable/unconfirmed feedback rather than a misleading empty list or enabled action.                 |
| Shared storage | Existing independent view and access semantics remain unchanged.                                                                                                          |
| Backup         | Existing Backup coverage of Shared storage is not proof of coverage of new private spaces; no such coverage is claimed here.                                              |

The Files frontend should render confirmed capabilities and access states
from the owning Files domain once the contract exists. It must not infer
permission from an app role or create real grants using a browser-local
fixture. Preview-only synthetic UI can use the contract above as a
non-operational design reference, clearly labelled.

## Dependencies before production implementation

1. **Core/platform owner decision:** a reviewed, narrowly scoped
   authenticated permission contract for ordinary family operations and a
   trusted eligible-member identity source. Existing platform roles and
   unrelated app permissions remain unchanged. No client-side identity,
   direct service access or weakening of the current gateway.
2. **Files/platform storage decision:** a separately qualified private
   user-data lifecycle and app-private domain metadata boundary.
   Preserve existing shared-root constraints, durable user data across
   ordinary app lifecycle, and clear ownership/retention semantics.
   No automatic migration of Shared storage, no new system permission
   requested by this checkpoint, and no claims about Backup integration.
3. **Domain implementation after contract approval:** persist stable
   ownership and explicit folder grants as Files-owned metadata, with
   conservative handling of unavailable or inconsistent records.
   Define ordinary operations and their semantics before exposing the
   UI or changing any existing route contract. Keep Files as a private
   domain, not a new Core file-management subsystem.

The above dependencies are required before claiming that family members
can perform ordinary write and sharing operations. A local-only metadata
prototype would not resolve them and must not be exposed as working
private storage.

## Acceptance on fictional data only (not run)

- Existing Shared storage listing, download and authorized ordinary write
  behavior remain unchanged.
- Two fictional members have separate private spaces, can see their own
  files, and receive only expressly assigned folder access.
- Owner grants View, changes it to Edit and revokes it; recipient UI
  reflects confirmed access, cannot share onward, and cannot perform
  owner-only permanent deletion. A View recipient can read; an Edit
  recipient can add a fictional file/create a folder and use supported
  edit operations.
- State and ownership/grants survive normal service lifecycle; unavailable
  identity or persistence does not become a confirmed empty inventory or
  enabled mutation.
- Review the ordinary browser entry points and common functional unit/
  integration tests on a disposable synthetic environment; real user
  accounts, files, systems and Backup runtime are outside this acceptance.

**Actual results:** read-only repository contract review completed. No
backend, manifests, permissions, API, frontend or host state changed;
the running product and future family operations have not been tested.
No fabricated implementation or integration evidence. Await the coordinated
Core/storage contract before proceeding with the production Files foundation.

## Approved private-contour follow-up — 2026-12-11

The owner approved a separate private family contour. The first bounded
implementation is in `apps/files/backend/internal/family`. It is **not
connected to production routes**. Existing Shared storage, global Core
roles, installed app grants, manifest, service startup and frontend remain
unchanged.

- `family.New(Repository, Members)` accepts an explicit Files-owned metadata
  repository and a trusted current Core member eligibility source. Unknown
  identity or repository errors are not empty results. Error during a save
  makes the catalog unavailable until reopened.
- `Create(actor, name)`, `List(actor)` and `Get(actor, folderID)` model
  private top-level folders, using an opaque server-created ID and a display
  label. Labels do not select host paths. `Listing` separates
  `myFolders` from `sharedWithMe`; views expose ID, name, owned and
  confirmed capability flags. The list contains no other people's grants.
- `SetGrant(actor, folderID, member, View|Edit)`, `Revoke` and owner-only
  `Grants` model explicit folder sharing. Edit includes read but never
  onward sharing or permanent deletion in this stage. Inactive recipients'
  metadata is retained; inactive owners' shares are not presented as
  available, without deleting metadata. Account removal never moves or
  deletes data.
- The Linux metadata adapter requires an already provisioned private,
  service-owned directory, fixed metadata filename, explicit initialization
  (never replaces an existing catalog), versioned JSON, bounded read,
  private file modes and atomic synchronized publication. It is exercised
  only in a synthetic temporary directory; it assumes one Catalog writer.
  No root path is selected by user input. It stores no actual document bytes.

**Contract for B2:** semantic model only, not a registered HTTP API:
`FolderView = {id, name, owned, capabilities:{view, edit, share, delete}}`,
`Listing = {myFolders, sharedWithMe}`. Fields reflect confirmed metadata;
not an authorization token. Any UI prototype must remain explicitly
synthetic until actual endpoint integration and receiver operations are
reviewed. No frontend changes in this branch.

**Remaining integration boundary:** Core must expose an approved narrow
member identity/eligibility contract and family-only operation authorization,
separate from existing shared-write permissions. A separately provisioned
durable private document root and integration of existing safe file
operations with current domain authorization are still required. No
public runtime route, account creation, real permission changes, document
access, Backup integration, or end-to-end user entrance claimed. The
disconnected implementation is not deployable as a family-space feature.
Confirm retirement/reactivation policy for retained grants before production.

**Actual validation:** Go 1.27.5 linux/amd64 installed in user-owned scratch
from the official distribution with SHA-256 verified. Five synthetic family
tests passed with race detector, including persistent metadata reopen,
View/Edit/revoke, retired member/owner, and uncertain save handling.
Family package vet passed. Existing Files service tests passed with race
detector. No real services, users, shared data, systemd or host permission
changes. Production gateway and the user-facing browser entry point have
not yet been validated because no runtime integration is exposed.

## Backend integration checkpoint — synthetic HTTP contract (2026-12-11)

The Files domain now binds its metadata catalog to real document operations
in a separately provisioned, private storage directory. The metadata and
document roots must be distinct, private sibling directories. Existing
Files safe relative operations are reused (the old upload API is unchanged);
names and IDs never choose host paths. A newly created folder obtains a
document directory before metadata publication. An uncertain commit retains
any unreferenced directory; no automatic cleanup or deletion is attempted.
The document adapter and metadata repository assume one service/catalog
writer. No runtime provisioning, real data or Shared storage is used.

The Core-side `auth.ResolveFamilyIdentity` binds the existing authenticated
principal to an explicit trusted member directory. It does not reinterpret
global roles or bypass normal gateway authorization. The directory must
return a current bounded snapshot with a stable member ID, display name
and a lifecycle generation. No default fallback to all Core accounts.
Files requires eligibility and generation in a single confirmed member
record. Metadata format 2 records the owner generation and each grant's
recipient generation. Format 1 is not automatically interpreted or removed.
A retired or replaced account cannot automatically reactivate an earlier
grant; the verified owner must explicitly grant again. Owner retirement
does not delete or transfer document bytes. An explicit recovery/ownership
decision is still required before reactivating retired owner data.

The following **in-process synthetic HTTP handler** was exercised; it is
not a registered Core gateway endpoint. It requires trusted integration
callbacks for identity and eligible-member selection, not browser-provided
identity. The existing Files service routes/manifest remain untouched.

| Method and handler route                               | Request / response                                                                            |
| ------------------------------------------------------ | --------------------------------------------------------------------------------------------- |
| GET /family/folders                                    | Listing: `{myFolders, sharedWithMe}`.                                                         |
| POST /family/folders                                   | `{name}` → 201 FolderView.                                                                    |
| GET /family/members                                    | `{members:[{id,name}]}`; excludes actor.                                                      |
| GET /family/grants?folder=ID                           | Owner-only `{grants:[{member,access,active}]}`. Inactive prior grants remain distinguishable. |
| PUT /family/grants?folder=ID                           | Owner `{member,access:"view"                                                                  | "edit"}` → 204. |
| DELETE /family/grants?folder=ID&member=ID              | Owner explicit revoke → 204.                                                                  |
| GET /family/entries?folder=ID&path=&offset=0&limit=100 | `{entries,total,offset,limit}`; folder-relative listing, ordinary Files Entry shape.          |
| POST /family/directories?folder=ID                     | `{path}` relative to folder → 204.                                                            |
| PUT /family/content?folder=ID&path=relative            | Existing bounded streaming upload, no overwrite → 204.                                        |
| GET /family/content?folder=ID&path=relative            | Attachment read using the existing safe operation, no active content rendering.               |

FolderView remains `{id,name,owned,capabilities:{view,edit,share,delete}}`.
Edit covers nested directory creation and new file upload at this checkpoint.
Share is owner-only; Delete is always false because permanent deletion has
not been implemented. Other edits and deletion require further review.
Capability flags are display data, not tokens. A domain operation uses current
access and holds the catalog grant stable during an in-flight operation;
subsequent operations observe revoke. No network, import, public sharing,
Backup compatibility or actual browser access is claimed. Unknown state
returns an error rather than a confirmed empty list.

**Validation:** Go 1.27.5, race tests for all Files backend packages and Core
auth passed; vet passed. The HTTP journey used in-process requests and
fictional identities, no real network listener. Verified create, upload,
read, picker, View/Edit, nested folder creation, relative listing, retained
inactive generation, explicit renewal, revoke, and reopening document bytes
from disposable sibling roots. Existing shared Files tests remain green.

**Activation blocker:** existing Core has authenticated IDs and roles but
does not yet supply a confirmed family eligibility lifecycle generation source.
The current native runtime provisions app-private data and Shared storage, not
a separate durable family document root with the required independent
lifecycle. Registration of production routes requires a separately reviewed
Core family-only capability/provider and durable root provisioning contract;
it cannot rely on the current broad shared-write grant or app-private purge
semantics. Therefore no production route, manifest, platform permissions,
systemd config, frontend, real accounts or host changes are made here.
The handler contract above is suitable for B2 synthetic integration only.

## Activation decision checkpoint — current Core boundary

Reviewed on the exact synthetic backend checkpoint
`8e82879f4f2695cc34f02ecbf48881ddd6fc2c08`, with main
`b38de7cc73bf9b41ca9d51fbfae995adf36851c1`.

**One activation blocker: Core has no authoritative household membership
lifecycle.** Its current user records identify authenticated accounts and
platform roles, not a distinct group of eligible family participants. The
account creation/disabled timestamps do not establish an explicit household
membership generation. An active account is not evidence that someone has
been enrolled in a family. Inferring eligibility from the global role,
activity, or the existence of an account would introduce an unapproved
default sharing policy. A disappearing/reappearing account cannot be assumed
to have the same family sharing eligibility.

The owner has approved a separate private contour, not an automatic
enrollment policy. The generation-aware Files model and tested in-process
handler already consume a confirmed identity/member contract. They must not
be activated by substituting the current plain users list.

### Decision needed, before wiring the runtime

- **Recommended:** explicit Core-owned household membership for existing
  accounts. Confirm which existing administrative actor may enroll/retire
  a household member and whether a new explicit enrollment is required at
  every reactivation. Retain an authoritative lifecycle generation and
  distinguish eligible, retired and unavailable. Files must not own account
  membership or infer it from the user's current session.
- **Alternative:** an explicitly designated preconfigured household for
  this one-server product. This still requires an authoritative Core-owned
  membership/lifecycle source and explicit renewal after eligibility ends.
  It must not mean every active Core account by default. Confirm how the
  household is provisioned and managed.
- Do not expose an incomplete family runtime while membership authority
  remains unresolved. Keep the existing synthetic handler contract for B2;
  its displayed grants are not a substitute for actual authorization.

Once that decision is explicit, the implementation can qualify a dedicated
persistent platform-owned document/metadata root distinct from both Shared
storage and the app-private purge lifecycle, and the approved narrow
Files-only family contract through the existing authenticated gateway and
native startup. The existing app manager's explicit data purge is for
app-private data; it is not an acceptable lifecycle for the new household
documents. Neither account retirement nor normal app lifecycle may delete
or move them. No ordinary Shared storage grant or global role is to be
reinterpreted. Backup qualification remains separate.

**Result:** no new runtime route, migration, membership records, grant,
root configuration or systemd changes were made. No real or synthetic
account provisioning was attempted in this checkpoint and no prior test
was rerun without code changes. The previously tested handler remains
unregistered and the previous synthetic evidence remains accurately scoped.

## Explicit household membership and conditional runtime integration

The owner approved explicit, separate household management on 11 December.
This supersedes the preceding activation decision checkpoint. Core now owns
the household membership generation independently of global platform roles.
Existing accounts are not enrolled automatically. Exclusion, account
deletion, or disabling an account ends membership; explicitly enrolling
again creates a new generation and does not revive prior folder grants.
Documents remain in the independent Files contour.

### Settings contract (B2)

Through the ordinary authenticated Core API:

- `GET /api/v1/family/members`: `{"accounts":[{"id":"…","name":"…","member":true}]}`
  lists eligible active existing accounts for an authenticated active
  administrator.
- `PUT /api/v1/family/members/{id}`: explicitly enroll an existing account;
  success is HTTP 204, including an already enrolled account.
- `DELETE /api/v1/family/members/{id}`: explicitly exclude a member;
  success is HTTP 204. This is not account deletion or document removal.

The UI must encode the account identifier in the route, respect ordinary
authentication and handle errors without claiming an enrollment succeeded.
Membership does not itself grant access to another person's folders.
Generation identifiers are internal, not part of the Settings contract.

### Files contract and activation prerequisites

The existing family handler contract above is registered under
`/api/apps/files/family/` via the ordinary native Files gateway, conditional
on confirmed membership, the separately requested `files.family` capability,
and explicit independent-root configuration. The grant uses the normal
manifest/consent lifecycle; existing Shared storage grants are unchanged.
Core provides the family identity internally, not through UI parameters.

`CLOUD_CORE_FAMILY_ROOT` is optional and must identify the dedicated
pre-provisioned private sibling named `family` outside the app data root.
The service requires private metadata and document directories and an
explicitly initialized current metadata repository. No automatic
initialization, data move or host provisioning accompanies these changes.
The family root is outside the app-private purge lifecycle. In the absence
of the approved configuration and initialized repository, family access
is unavailable rather than falling back to Shared storage.

The ordinary synthetic native-process gateway scenario validates folder
creation, document upload/read, explicit sharing and revocation, and
continued Shared storage access. The scoped family tests cover generation
renewal and retained documents. Edit currently supports folder creation
and upload/read as described above; it does not permit deleting another
owner's documents. Backup integration and additional editing operations
remain separate work.

No live provisioning, real account changes, deployment, or real systemd
activation has been performed. The PostgreSQL lifecycle migration test
requires an authorized disposable database; the current environment has
none. B2's actual browser UI remains outside this package. Production
activation requires independent review of the root provisioning and
lifecycle and verification on an authorized disposable environment.

## Offline fresh-storage preparation

The supported app package builds the native `files-service` executable.
The current Debian Core staging package is inspection-only or a disposable
DynamicUser fixture; it neither installs Files nor provisions its service
identity or persistent family directories. Normal app start/update/uninstall
must not initialize or migrate this data. Do not add this operation to a
package maintainer script or automatic startup.

The native executable now has an explicit offline `--prepare-family` mode.
It uses the configured `USECLOUD_FAMILY_ROOT` and requires a new, already
platform-prepared private directory named `family` with exactly two empty,
private, service-owned child directories: `metadata` and `documents`.
Run only as the established Files service identity, with the service stopped;
this is not a readiness probe and must not run concurrently with Files.
It initializes the current version-3 catalog using the existing non-replacing
repository operation and exits without opening a service socket.
It never creates directories, changes ownership, moves existing data or
reinitializes a populated layout. A repeat invocation, unavailable layout,
or failed initialization is an error, not a signal to clear or repair data.
Ordinary start still opens the existing catalog and returns family unavailable
if the independent storage is not ready.

### Disposable installation acceptance protocol (not run)

1. Use an authorized fresh Debian 13 disposable guest with a disposable
   PostgreSQL database, verified local Core and Files artifacts, and synthetic
   accounts only. Apply the normal Core migration and confirm the household
   tables are initially empty.
2. In that guest, provision the dedicated sibling family root and its empty
   child directories for the stable Files service identity through approved
   platform provisioning. No Shared storage or app-data content is moved.
   The platform root configuration remains explicit.
3. Before starting Files, invoke its packaged executable with
   `--prepare-family` and the explicitly configured family-root environment
   as that service identity. Require success once; require subsequent
   preparation to report failure without changing the catalog.
4. Activate the normal signed/verified Files package and explicitly consent
   to the family capability. Use the authenticated gateway to enroll a
   fictional account, create a folder/document, grant/revoke access, and
   confirm the existing Shared storage journey is unaffected.
5. Confirm stop/start and normal app update/uninstall-retain preserve the
   independent catalog and document checksum. Verify explicit app-data purge
   only on disposable fixtures, not user storage; it must leave family data.
   Confirm unconfigured/missing metadata is unavailable and is not recreated.
6. Record actual migration, packaged process startup and lifecycle results.
   Do not mark this production-ready based on the synthetic Go tests.

The preparation entry point and preservation checks have been exercised with
temporary synthetic directories only. No guest, PostgreSQL migration,
systemd, application package install or host ownership operation was run.

### Confirmed ownership lifecycle (owner decision, 12:07 MSK)

Core now supplies an immutable-per-account-incarnation family subject in
addition to the authenticated platform account ID and membership generation.
Migration 005 assigns each existing/new account its own subject without
enrolling anyone. It persists with that account through exclusion, explicit
re-enrollment, disable/re-enable and display-name changes. Deleting an account
ends that incarnation; a subsequently created account receives a different
subject even if its display name or platform ID is reused. The ordinary
authenticated session supplies the subject, and the family directory confirms
both account ID and subject before routing. The public principal and Settings
candidate API are unchanged.

Files stores folder ownership by subject, not display name, login ID or
membership generation. Only currently eligible members can use family
operations. After explicit re-enrollment of the same account, its own folders
and documents automatically appear again. Old incoming and outgoing grants
remain inactive because sharing is tied to the recipient and owner membership
generations. The first new explicit outgoing grant in a new owner generation
retires the previous outgoing grant set; it never reactivates another share.
The owner-visible grant status marks earlier grants inactive. Exclusion and
account deletion do not move, erase or transfer files. A different/new account
does not inherit retained data. Recovery of deleted-account documents is a
separate unimplemented lifecycle; no Backup claim is made.

**B2 contract:** Settings continues to use platform account IDs in
`/api/v1/family/members`. The existing Files member picker and grant API
retain their JSON shapes; their opaque `id`/`member` values now identify the
stable family subject. Use IDs returned by the Files member picker, not
Settings account IDs or usernames, when granting/revoking a folder.
The subject and generation in the internal gateway envelope are not public
principal or Settings management fields.

Metadata version 3 distinguishes this stable subject ownership from version 2,
which was only a development checkpoint using account IDs. An older catalog
is not automatically reinterpreted, overwritten, moved or removed; it remains
unavailable pending an explicitly reviewed migration if one is ever needed.
Fresh initialization creates version 3. No real version-2 deployment or
data migration was attempted.

Synthetic HTTP tests cover exclusion, re-enrollment, read of the same own
document, inactive outgoing and incoming shares, explicit new sharing without
reviving another recipient, and replacement account with retained bytes.
The native Files/gateway fixture also verifies the re-enrolled owner's read
and explicit renewed grant. The prepared PostgreSQL integration test checks
stable subjects on re-enrollment and different subjects on account recreation,
but was NOT RUN; disposable database and systemd acceptance still remain.

### Runtime acceptance checkpoint: existing CI boundary

Historical evidence: [OCI Debian lifecycle run 47442997400](https://github.com/iamfromhe1l/useCloudOS/actions/runs/47442997400),
[workflow at 61109038](https://github.com/iamfromhe1l/useCloudOS/blob/611090386ed70d682c3bfa6b772780ad8ab40f50/.github/workflows/oci-debian-lifecycle.yml).
It used a checksum-pinned Debian 13 amd64 cloud image, an Ubuntu 24.04
runner, QEMU TCG, bounded timeout, no repository write permissions, local
signed fixtures, PostgreSQL and Docker inside the guest. The actual Core
binary was built at 529b3e1537b9e7f2aa76f03a05c39a5ec7f6d103, not
this feature. The workflow was restricted to the one-off
`test/oci-debian-runner` branch. Neither that workflow nor its guest
script exists on the current feature checkout. It also used runner-side
sudo package installation, fetched guest packages and exercised Docker
and a local image registry. It is not a current, cost-confirmed or native
Files acceptance path. Do not copy its trigger, Docker steps or host
setup into this PR.

The existing `Files backend` workflow already runs the native gateway
fixture on Ubuntu 24.04 with pinned actions, contents-read permissions,
no persisted checkout credentials and a 12-minute job timeout. The
existing test `TestFamilyFilesThroughGateway` now prepares its new private
root through the real executable's explicit preparation entry point,
performs the existing synthetic journey, stops and starts the native
Files process once, and compares the exact synthetic document and
unchanged Shared marker through the gateway after restart. It also
checks that the previously revoked grant stays absent. There is no new
workflow, job, external service, increased timeout, package installation,
or secret dependency. This test passed locally with the native executable
and temporary Unix socket. It is a process lifecycle fixture, not real
Core daemon/systemd or PostgreSQL acceptance.

**Full Debian 13 runtime/PG migration: NOT RUN.** Current CI has no
confirmed disposable Debian/systemd/PG environment for this feature.
Before attempting a separate runtime acceptance, confirm an authorized
isolated Debian 13 guest and a bounded no-extra-cost runner allocation
with the owner. Use an independently verified pinned image and the exact
final feature SHA, no repository write permissions, no user secrets,
no Docker, no host mounts and no live systems. Reuse normal Core/Files
packaging, signing and explicit consent; no new guest infrastructure
should be silently added to the final PR.

For the migration-specific acceptance, verify a synthetic pre-feature
database with migrations 001–003 and an existing fictional account/row;
start the final Core built at the exact feature SHA so 004 and 005 apply
through the normal migration runner. Confirm prior rows are retained,
both migrations are recorded exactly once, no account was implicitly
enrolled and an existing fictional account receives a stable subject.
Then follow the isolated installation/prepare/restart protocol above:
compare the synthetic document and Shared marker bytes before and after
the normal restart, record exact build identifiers, package/version,
migration records and guest lifecycle status. This has not been
executed; the native fixture does not substitute for it.

## DS3 integration version boundary

Main 94e9fd215f3f77055be9f17a965bf75f4e4f4e9c already contains Files 0.6.0
from DS3. This combined source reserves Files 0.7.0 and
`usecloud-files-v0-7-0`, with matching manifest, registration, Store recipe,
lockfile, current test and development artifact paths. Historical 0.5.0 and
0.6.0 evidence remains historical and is not reused. The changed public
manifest validator reserves 0.3.0 with permission registry v3 and pinned
workspace dependents. No other app artifact is released by this source
alignment; any later rebuilt distributable must have its immutable identity
reviewed before publication. HostContext and manifest API remain v1. No
signed install, package publication or private-root/native acceptance on
this new pair is implied.

## Find entries in the selected Family folder

`GET /family/entries` accepts optional `q` and `sort` on the existing authorized
folder and relative path. Search trims the query and matches a literal
substring of each visible immediate name after Unicode lowercasing. A supplied
query must be valid UTF-8, nonblank and at most 400 bytes, without control
characters or path separators. Duplicate and unknown parameters are rejected.

Folders come first. Choose `name` (default), `modified` (newest), `size`
(largest) or `type` (file extension), with the existing name tie-breaker.
The listing applies the 50,000-entry scan limit before filtering, sorts all
matches before paging and reports the filtered total. Each page is a fresh
listing, so concurrent changes can move entries between pages. No file
contents, descendants or sibling roots are searched.

Supplying either option adds both the applied `q` and `sort` to the response.
The client requires this confirmation for nondefault requests so a legacy
service cannot present an unfiltered page as a search result. The original
response shape remains available when both options are omitted.
