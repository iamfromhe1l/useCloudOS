# UC-113 — Family Files foundation checkpoint

**Status: BLOCKED at the integration boundary / not implemented.** Reviewed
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
