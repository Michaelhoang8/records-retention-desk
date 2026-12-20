# Records Retention Desk

**A tool for keeping an office's files for exactly as long as the rules say, and then destroying them safely with a paper trail.**

It files 2,599 real government records, each under its own government's retention rules: 1,013 public information requests and 622 contracts from a U.S. federal inspector general's office under the U.S. National Archives schedule, and 533 contracts and 431 grant files from the Government of Alberta under Alberta's records disposition authority. It works out the day each file may legally be destroyed, lets you freeze files under a legal hold, and walks a reviewer through destroying what's due with a printable certificate.

**[Open the live desk](https://michaelhoang8.github.io/records-retention-desk/)**

![The records room: 50 boxes on six shelves, every file a coloured line](docs/media/hero.png)

## What you can do with it

- **See the whole records room at a glance.** Every box sits on a shelf, and every file is a thin line coloured by its status: still in use, being kept, ready to destroy, on legal hold, or destroyed.
- **Move through time.** Drag the date dial, or press *Play the years*, and watch files come due as their retention periods run out.

  ![The room aging from 2024 to 2033 as files come due](docs/media/room-over-time.gif)

- **Find any file** by request number, vendor, subject or box. Each file opens a card showing the rule that applies to it, its legal authority, and a retention clock from the day it closed to the day it may be destroyed.

  ![A file card with its retention clock](docs/media/file-card.png)

  ![An Alberta contract under ARDA item 0685](docs/media/alberta-card.png)

  ![An Alberta grant file under ARDA item 0715](docs/media/grant-card.png)

- **Key in records from paper.** Sixty real records arrive as source documents at *File intake* and stay off the shelves until someone keys them in:
  - **Checked as you type.** Every field is validated on each keystroke: dates must be real and written YYYY-MM-DD (the documents show them as 12/13/2024, the way the sources print them), amounts must be positive, record numbers must fit the issuing government's format, a request can't close in the future, and a grant's last payment must fall inside its fiscal year.
  - **Duplicates caught.** A number already on file is refused, and a near-match such as `800885` against `80088508` gets a warning. Amendment numbers like `20AEM842(a)` are refused, with a note to file them under the original contract.
  - **Suspect values confirmed.** Impossible-looking dates, like an end date in 2424, can be saved only after the keyer confirms they match the document, and they're flagged for correction.
  - **A live preview** shows the rule, box and destruction date the record will get before it's saved.
  - **Second-person check.** A second person keys the same document again without seeing the first entry. Fields that don't match are shown side by side and resolved against the document before the record is filed. Verifying your own keying draws a warning.
  - **A scoreboard** tracks keystrokes per hour, time per document, first-pass accuracy against the original document, mistakes caught by verification and mistakes that slipped through.
  - Enter moves to the next field and saves on the last one, so a document can be keyed without touching the mouse.

  ![Keying a request slip: the date is rejected until it's in YYYY-MM-DD](docs/media/keying.gif)

  ![Verification catching a mismatched date before filing](docs/media/verify.png)

- **Place and release legal holds.** A held file can't be destroyed, even after its time is up, until someone releases the hold with a reason on record.
- **Run a destruction review.** The desk lists only files that are past their date and not on hold. You tick the ones you've checked, sign as reviewer, and confirm. It issues a numbered certificate of destruction naming each file, the boxes they came from and the rule they were destroyed under.

  ![A certificate of records destruction](docs/media/certificate.png)

- **Browse the full rulebook.** All 322 items of the National Archives General Records Schedule, searchable, with the two that govern this room highlighted.
- **Download the inventory** as a spreadsheet (CSV) for whatever date you're looking at.
- **Check the activity log** to see every hold, release and destruction made at the desk.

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

The *Data checks* tab also shows how the requests ended. Most were closed without records being released: 473 were not proper requests and 177 were referred to another agency.

## How it's built

- `scripts/build_desk.py` reads the raw files in `data/raw/`, cleans them, matches each record to its rule, computes the destruction dates, files records into boxes and writes `docs/data/desk.json`.
- `docs/` is a static site (plain HTML, CSS and JavaScript, no framework) published with GitHub Pages. `docs/intake.js` is the keying screen. Holds, destructions, keyed records and the activity log are saved in your browser, and *Reset the desk* clears them.
- `tests/` checks the counts against the sources, the date arithmetic (including leap days), that the rules match the schedule, that no box mixes kinds or years, that bad rows are logged, and that the intake backlog is the fixed set of 60 records including the three impossible dates.

```bash
pip install -r requirements.txt
python scripts/build_desk.py   # rebuild docs/data/desk.json from data/raw
python -m pytest -q            # run the checks
python -m http.server -d docs  # open http://localhost:8000
```

Fonts: Bricolage Grotesque and IBM Plex, self-hosted under the SIL Open Font License.
