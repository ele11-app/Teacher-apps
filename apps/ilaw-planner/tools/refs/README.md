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

## Grade 7 (all subjects)

`python3 grade7.py` makes `g7-*.json` (Science, Mathematics, English, Filipino, Araling Panlipunan, Values, Music and Arts, PE and
Health, TLE with its ICT part). `books7.py` holds the books and their pins.
- OpenStax changed these books to CC BY-NC-SA on April 23 to 28, 2026. Each pin is the last commit before March 2026, where both the
  LICENSE file and the collection say CC BY 4.0. The reader refuses a collection that does not say so. NEVER move the pins forward.
- Clone github.com/openstax/osbooks-<repo> (`--filter=blob:none`) into /tmp/os for every repo named in books7.py.
- Notes from government and international pages are facts in ILAW's own words, never copied text, each with its page.
- `words` are English search words for competencies written in Filipino or in words that the books do not use.
- No reference: TLE "table napkin folds" and "services in industrial arts". Nothing is given for these rather than a wrong page.
- No links to DepEd's exemplars for Grade 7 yet.
