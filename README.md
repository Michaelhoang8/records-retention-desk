# Records Retention Desk

<p align="center"><img src="docs/media/records.webp" alt="Shelves of coloured boxes. As the years go by, the files in them turn red when they can go. Then the same files boxed two ways: one room empties, the other stays full" width="100%"></p>

Every office has files it must keep for years and then get rid of. This works out the day each one can go, stops you when it
can't, and gives you a certificate when it's done.

It's filled with 2,599 real government files: contracts, grants and information requests from a US inspector general's office
and the Government of Alberta, each under its own government's rules.

**[Open the desk](https://michaelhoang8.github.io/records-retention-desk/)**

## One file keeps the whole box

You throw out boxes, not files, so a box has to stay until the very last thing in it can go. I took the same 2,596 files and
boxed them five ways. **[Watch two rooms empty](https://michaelhoang8.github.io/records-retention-desk/boxes.html)**.

| How you box them | How late a file goes, on average | Boxes left in January 2032 |
| --- | --- | --- |
| By the day they can go | 7 weeks | 6 of 65 |
| By the day they finished | 1.6 years | 21 |
| By their number | 1.8 years | 21 |
| By the day they started | 3.3 years | 39 |
| Whatever fits | 4.8 years | 64 |

The page also shows what happens when a court case puts a few files on hold, and it'll box your own list: paste in what each
file is, when you finished with it and how long to keep it, and save the result as a spreadsheet.

## What you can do at the desk

- **See the whole room.** Every box is on a shelf and every file is a thin line, coloured by whether it's still in use, has to
  be kept, can go, is on hold or has gone.
- **Move through time.** Pull the date along, or press *Play the years*, and watch files come due.
- **Find any file.** Its card shows the rule, where the rule comes from, and how far along it is.
- **Key in records from paper.** Sixty real records arrive as source documents at *File intake* and stay off the shelves until someone keys them in:
  - **Checked as you type.** Every field is validated on each keystroke: dates must be real and written YYYY-MM-DD (the documents show them as 12/13/2024, the way the sources print them), amounts must be positive, record numbers must fit the issuing government's format, a request can't close in the future, and a grant's last payment must fall inside its fiscal year.
  - **Duplicates caught.** A number already on file is refused, and a near-match such as `800885` against `80088508` gets a warning. Amendment numbers like `20AEM842(a)` are refused, with a note to file them under the original contract.
  - **Suspect values confirmed.** Impossible-looking dates, like an end date in 2424, can be saved only after the keyer confirms they match the document, and they're flagged for correction.
  - **A live preview** shows the rule, box and destruction date the record will get before it's saved.
  - **Second-person check.** A second person keys the same document again without seeing the first entry. Fields that don't match are shown side by side and resolved against the document before the record is filed. Verifying your own keying draws a warning.
  - **A scoreboard** tracks keystrokes per hour, time per document, first-pass accuracy against the original document, mistakes caught by verification and mistakes that slipped through.
  - Enter moves to the next field and saves on the last one, so a document can be keyed without touching the mouse.
- **Put a file on hold.** It can't be destroyed, even when its time is up, until somebody lets it go and says why.
- **Get rid of files.** It only offers the ones that are past their day and not on hold. You tick the ones you've checked and
  sign, and it gives you a numbered certificate with every file, its box and the rule it went under.
- **Read the rules.** All 322 kinds of file in the US National Archives' list, with a search box.
- **Save the list** as a spreadsheet for whatever date you're looking at.

## The records and the rules

| What | Where it comes from |
| --- | --- |
| Retention rules | U.S. National Archives (NARA) General Records Schedule, machine-readable CSV, Transmittal 37: 322 items |
| Information request files | Treasury Inspector General for Tax Administration (TIGTA) Freedom of Information Act logs, 2022 to 2024: 1,013 requests |
| U.S. contract files | USAspending.gov contract awards funded by TIGTA: 622 awards, 2014 to 2028 |
| Alberta retention rules | Government of Alberta Administrative Records Disposition Authority (ARDA), schedule 1986/050, items 0685 (contracts) and 0715 (grants) |
| Alberta contract files | Government of Alberta sole-source service contracts, Environment and Parks: 533 contracts plus 98 amendments, from 2015 |
| Alberta grant files | Government of Alberta grant payments disclosure, Environment ministry, fiscal years 2019-20 and 2022-23: 431 grant files built from the individual payments |

The U.S. data is public domain; the Alberta data is under the Open Government Licence – Alberta. The request logs carry no requester names, and vendor and recipient names were left out of the Alberta files because some are private individuals.

Four rules apply here:

- **GRS 4.2.020, access and disclosure request files.** Destroy 6 years after final agency action, or 3 years after a final court ruling, whichever is later. NARA's own CSV flags this item as *not machine-implementable*, so the desk applies the published wording: the clock starts on the closing date, and a case that goes to court is put on legal hold until the ruling.
- **GRS 1.1.010, financial transaction records**, which covers contracts. Destroy 6 years after final action. The desk treats the end of a contract's performance period as final action, so contracts still running count as in use.

- **ARDA 0685, contracts (Alberta).** Keep 10 years after the contract expires and all its conditions are met, then destroy. A contract number ending in "(a)" is an amendment, so it's filed with its original contract, and the clock starts on the latest end date across them.
- **ARDA 0715, grants (Alberta).** Keep 7 years after all grant requirements are met, then destroy. ARDA counts financial records by fiscal year, so the clock starts when the fiscal year of the last payment closes (March 31). Payments to one recipient under one program in one year are filed together as one grant file. ARDA itself says grants tied to a ministry's own mandate must follow that program's schedule instead, so 5,415 surface-rights compensation payments to landowners were left out.

Box numbers and shelf positions are the desk's own filing: files are grouped by kind and by the year their clock starts, 40 to a box.

## Data checks

Every source row is checked on the way in, and problems are kept in a visible list instead of being dropped:

- 2 request rows with no closing date
- 6 U.S. contracts with a zero or negative value (money taken back, not new spending)
- 13 Alberta contract numbers listed twice (amounts combined)
- 8 Alberta amendments written as `20AEM838a` instead of `20AEM838(a)`; they're recognised as amendments, and 3 of them join an original contract already on file
- 5 Alberta grant files whose payments net to zero or less (payments reversed)
- 3 Alberta contracts with impossible end dates (two on 1 Jan 2050, one on 31 Mar 2424), kept as published and flagged for correction. Two of them, `800885` and `80088508`, look like the same contract entered twice
- The 2022-23 grant file writes dates as M/D/YYYY while earlier years use YYYY-MM-DD; they are converted on the way in

The *Mistakes I found* tab also shows how the requests ended. Most were closed without records being released: 473 were not proper requests and 177 were referred to another agency.

## How it's built

- `scripts/build_desk.py` reads the original files in `data/raw`, cleans them up, matches each one to its rule, works out
  the day it can go, puts it in a box and writes `docs/data/desk.json`.
- `docs/` is the site: plain HTML, CSS and JavaScript. What you do at the desk is saved in your browser, and *Reset the desk*
  clears it.
- `boxes/` works out the box race and packs it into one page.

```bash
pip install -r requirements.txt
python scripts/build_desk.py
node boxes/build.mjs
python -m http.server -d docs     # then open http://localhost:8000
```

## Checking it

```bash
python -m pytest -q
node --test boxes/*.test.mjs
```

The tests check the counts against the original files, the dates (leap days included), that no box mixes kinds or years, that
bad rows are written down and not dropped, and that no other way of boxing ever beats boxing by the day files can go. CI also
uses both pages in a real browser, right through to the certificate, on a computer and at phone size.

## Good to know

- How long you have to keep something depends on where you are and what it is. Check before you shred.
- The boxes are mine. The files are real, but I don't know which shelf they're really on.
- The request logs only say which year somebody asked, so the box race counts those from the middle of it.

## Licences

The US records are in the public domain. The Alberta records are under the
[Open Government Licence – Alberta](https://open.alberta.ca/licence). The lettering is Righteous and Urbanist, both under the
SIL Open Font License, with copies in `docs/fonts`.
