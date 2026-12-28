# Shared folder · Network share plan

Open a folder in Shared storage, without a search or selection, on its first page.
Choose **View → Plan network share…**. Edit the proposed name, inspect the Finder
and Explorer examples and expand **Samba settings**. Recheck reads only. Escape
returns to View. No name or plan is saved.

## Trust boundary

- Runtime **HOLD**. Core allows ordinary users to read Shared. Its gateway
  forwards app grants, not a trusted administrator role to Files. A new
  shared-read route could not enforce admin-only access. This local preview
  uses only existing authorized data. The menu additionally requires the host's
  effective Shared write permission (so read-only accounts and installations
  without that grant see no action). This UI condition is not authorization.
  No backend route, manifest change, new grant or privileged operation.
- Both folder queries must be settled. Opening or rechecking requests the
  existing Files GET /root and GET /entries for this exact relative path
  (offset 0, limit 1). The listing is bounded in response size by pagination.
  Files resolves the directory beneath its Shared descriptor with openat2,
  NO_SYMLINKS and NO_XDEV. No recursive inspection. Read-only storage is OK.
  Root and directory reads are separate observations, not a file identity,
  reservation, proof of unchanged contents or authorization to publish a tree.
- The check times out at 10 seconds. Confirmation expires after 60 seconds
  or on offline notification. Changing context or losing the required grant
  discards the dialog. No background polling, retry, credential or server probe.
- The proposed section uses only a restricted ASCII name (1–32 characters).
  The Shared relative path is display-only. See the upstream
  [Samba smb.conf manual](https://www.samba.org/samba/docs/current/man-html/smb.conf.5.html)
  for available, read only, guest ok, browseable, follow symlinks and wide links.
  This disabled fragment lacks a server path and account mapping. Never install
  it. Host identity, service, name conflicts, network reachability, actual SMB
  users and ACLs remain unverified. Activation would require a separately
  authorized administrator boundary and fresh server-side validation.

## Chromium evidence

Synthetic Files app in its ShadowRoot. Baseline View menu at
94e9e376cbf74059585d2397bb22633d32877f00 in [before](before/).
Base advanced only in Backup. [After](after/) covers both themes at
1440×900 and 390×844, menu, ready, settings, denial, 200% root text
and half-size CSS viewport for reflow. These last two are independent
layout checks, not native OS magnification. Review found an excessively
small inner scroll area at large text. The final dialog scrolls as one unit.

Run from apps/files/frontend with project dependencies and Playwright Chromium:

```sh
npm test
npm run build
npm run test:e2e -- share-plan.spec.ts
```

The standard projects cover compact light and desktop dark. For the additional
two captures swap colorScheme in a temporary project copy and set SHARE_CAPTURE
to an empty temporary directory. No live NAS, SMB connection or mount test.
