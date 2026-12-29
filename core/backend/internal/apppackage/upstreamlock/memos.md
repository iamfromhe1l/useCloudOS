# Memos 26.11.3 offline observation

Call `MemosSnapshot()` without arguments. Display metadata only when the error
is `ErrDigestOnly`. Any other result must withhold the entire observation.
This snapshot does not register a Store supply subject or authorize installation.

## Capture sources

`testdata/memos-26.11.3/release.json` is a curated extract, with its own
byte pin. The GitHub fields come from the [release record](https://api.github.com/repos/usememos/memos/releases/tags/26.11.3)
(id, tag_name, html_url, draft, prerelease, published_at), the [tag ref](https://api.github.com/repos/usememos/memos/git/ref/tags/26.11.3)
(ref and direct commit SHA), and the [license metadata](https://api.github.com/repos/usememos/memos/license?ref=26.11.3)
(SPDX identifier). Repository and tag identify the GHCR request. The
[release workflow](https://github.com/usememos/memos/blob/09a874553a767d0b627c430b896809cf4cf8c3e6/.github/workflows/release.yml)
names the registry. The exact tag has no v prefix.

The three `.json.bytes` files are unchanged HTTP response bodies from
`https://ghcr.io/v2/usememos/memos/manifests/` with these selectors:

| File | Selector | Bytes |
| --- | --- | ---: |
| index | 26.11.3 | 2385 |
| amd64 | sha256:5466b9cc0b652b7f93bba3a3e5f4d77fd8552420c6e98ea07508a04d4bcef86a | 1240 |
| linked | sha256:acf3927b2fd8f03cb366f3ad76ae4dffd935da899870b3a3fad2942157788d48 | 838 |

At capture, each SHA-256 matched Docker-Content-Digest. The index hash is
`sha256:544d36b5f2a0747addb16e320bd601fddf626e29d71ddcbd371c3443c2636274`.
Offline tests require the same bytes and exactly one linux/amd64 subject
and linked descriptor. The index lacks the source annotations required by
the general verifier. The separate GitHub record cannot establish the build
source. The linked manifest advertises an in-toto SLSA v1 predicate only.
No statement, image config or layer was fetched. Signature and publisher
trust remain unverified. Tags can move.

The [upstream instructions](https://github.com/usememos/memos/blob/09a874553a767d0b627c430b896809cf4cf8c3e6/README.md),
[Dockerfile](https://github.com/usememos/memos/blob/09a874553a767d0b627c430b896809cf4cf8c3e6/scripts/Dockerfile)
and [entrypoint](https://github.com/usememos/memos/blob/09a874553a767d0b627c430b896809cf4cf8c3e6/scripts/entrypoint.sh)
describe data placement and privilege handling. This check makes no claim
about runtime compatibility, access or recovery.
