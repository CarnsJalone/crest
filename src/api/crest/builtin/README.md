# Built-in items

Swells, breaks and principles that ship with every crest install. They use the same file format
as a config directory (`NN.<id>.<kind>.yaml`) but have no `crest.yaml`.

- They are loaded and synced at every startup, so a release can fix their wording.
- They are read-only in the app and left out of export.
- **Ids are permanent.** An id is the analytics key for past waves. Never rename one: add a new
  id and drop the old one.
- Built-ins only reference other built-ins (`swells`/`breaks` on a break or principle included),
  and every break is used by a built-in swell, except the `trusted-contact` one
  (`reach-out-to-a-contact`): it is offered per person by the Support page.
- To change one, add a file with the same id to your config directory. It replaces the built-in.
  Remove the file and the built-in comes back.
