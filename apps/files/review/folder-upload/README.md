# Upload a local folder to Shared storage

Open an existing location in Files → Shared storage, then choose **Upload folder**.
Check the destination and use **Choose local folder**. The system picker may
ask for permission to share files with the page. This only prepares a local
review. **Create and upload** is the separate confirmation for the displayed
paths. Cancel before confirmation makes no writes.

Only files exposed via `webkitdirectory` and `webkitRelativePath` are reviewed.
The browser may omit entries or include hidden files. Empty folders and local
filesystem metadata are not transferred. Files cannot identify local symlinks
resolved by the picker, certify a complete tree, or recreate special entries.
Without directory selection, use **Upload files** for individual files.
Folder drops remain unsupported.

The selection is rejected as a whole for unsupported paths, inconsistent roots,
ambiguous local names or invalid sizes. The current file selection limit (20)
and one server upload allowance for the entire batch bound the data volume.
At most 12 new directory levels and 60 operations keep the review and potential
partial changes bounded. The review compares Unicode NFC/lowercase keys for
collisions but sends original names unchanged.

On confirmation Files checks current write availability, reported free bytes
and the existing destination, including hidden names. Incomplete matches
(over 100 results) block submission. The server's exclusive mkdir and
no-replace PUT remain authoritative under races. This is a sequence of
path-based requests, without a lock across requests or a guarantee against
concurrent directory moves. The first step always creates the selected root.
No existing folder is merged. Each parent needs its own matching confirmation
before a child can be sent.

On error, stop, permission loss or disconnect, inspect **Folder results**.
Confirmed items remain. An in-flight request may have reached the server even
if its response was lost. Close the report and inspect Shared storage, enabling
hidden files if needed. Verify content independently. Use the existing file
uploader for individual missing files in the appropriate folder. Reconnecting
does not resume the batch. There is no automatic retry, rollback or persisted
queue. Closing Files discards the report.

## Chromium evidence

The Files application fixture uses a real directory input, temporary text
files and simulated gateway responses. In the partial case the first file PUT
loses its response after four confirmed directory creations.

| Layout | Review | Unknown outcome |
| --- | --- | --- |
| Desktop dark | [Review](desktop-dark-review.png) | [Results](desktop-dark-partial.png) |
| Desktop light | [Review](desktop-light-review.png) | [Results](desktop-light-partial.png) |
| Compact dark | [Review](compact-dark-review.png) | [Results](compact-dark-partial.png) |
| Compact light | [Review](compact-light-review.png) | [Results](compact-light-partial.png) |

Run from apps/files/frontend with Chromium available:

```sh
npm run test:e2e -- -c playwright.ds3-files.config.ts folder-upload.spec.ts
```

[Desktop](desktop-dark-receipts.png) and [compact](compact-light-receipts.png)
show two sibling folders containing чек.pdf. The browser test compares the
relative path of each File passed to XHR with the complete PUT destination.
The second reply is lost. Reconfirming the tree finds the existing root and
sends no further writes. The empty third folder is absent from the FileList.
