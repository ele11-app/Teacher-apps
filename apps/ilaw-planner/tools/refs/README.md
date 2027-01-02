# Built-in references (web/src/data/refs)

`python3 build.py` makes `g8-science.json`: the parts of free books that teach each competency of DepEd's Grade 8 Science
Budget of Work, and short fact notes (ILAW's own words) from government pages.

LICENSES. ILAW is a paid app, so only texts that allow commercial use may go in.
- OpenStax changed Concepts of Biology, Biology 2e, Chemistry 2e and Astronomy 2e to CC BY-NC-SA in March 2026. The commits
  pinned in toc.py are the last ones released under CC BY 4.0 (February 2026); that license is irrevocable for them. NEVER move
  these pins forward. OpenStax Physics is still CC BY 4.0.
- Every plan that uses a part prints its authors, title, section, license, link, and "adapted".
- CK-12 (non-commercial), DepEd lesson exemplars and textbooks (need permission for paid use) must not be copied here. Link only.

First: clone github.com/openstax/{osbooks-biology-bundle,osbooks-chemistry-bundle,osbooks-astronomy,osbooks-physics} with their
full history (`--filter=blob:none`) into /tmp/os.
