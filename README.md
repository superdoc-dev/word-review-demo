# Redline Desk

[Try Redline Desk](https://viclaw.superdoc.dev/)

Review a fictional acquisition agreement or open a local Word document. The sample starts on a change from 30 days to 10 days. Accept or reject it, navigate to the next proposal, reply to a comment, and download a DOCX to continue reviewing in Word.

Writable documents start in Editing, where typing changes the document directly. Choose Suggesting to track your edits under the current reviewer name, or Viewing to inspect existing markup with a read-only document. See [SuperDoc document modes](https://docs.superdoc.dev/editor/document-modes/) for the built-in behavior and examples.

- [Sample acquisition agreement](public/fixtures/northstar-acquisition.docx)
- [Longer review fixture](public/fixtures/northstar-extended.docx)
- [SuperDoc editor quickstart](https://docs.superdoc.dev/editor/quickstart/)
- [SuperDoc Word review and compatibility](https://docs.superdoc.dev/editor/docx-support/)

Use **Find** to highlight matches. **Replace** expands the tray and acts on the current match. **Replace all** confirms the number of matches before editing. In Suggesting, the replacements become Word tracked changes that you can accept or reject. [SuperDoc Find and Replace](https://docs.superdoc.dev/editor/custom-ui/search/)

## Try Cat Mode

Open the sample and select the cat icon in the toolbar. Use Up and Down to cycle through the three passages, then press Space or click Fire. On a phone, use the two arrows and Fire in the dock. The first shot proposes a replacement. Each follow-up marks a word or short phrase in the same sentence for deletion. On desktop, **Review shot** opens the latest pending redline for the aimed passage, and **Back to Cat Mode** returns to that passage. On a phone, tap **Review**. Download the DOCX to keep the pending edits. Escape or Close exits Cat Mode. Sound starts on and plays after a Word redline is confirmed. The Sound button remembers your choice in this browser.

The artwork and beam are browser overlays. The confirmed replacement is authored through the [SuperDoc Document API](https://docs.superdoc.dev/document-api/tracked-changes/) against the current revision. The local file workspace provides the regular editor and review controls.

## Run the editor

Use Node 22.12 or newer.

```sh
npm ci
npm run dev
```

Open the URL shown by Vite. The sample is at `/`. The local-file editor is at `/open/`. For a production build and browser tests:

```sh
npx playwright install chromium webkit
npm test
REDLINE_WEBKIT=1 npx playwright test
```

The app uses SuperDoc 2.41.1 with its bundled DOCX Engine 0.40.0. The footer shows the installed SuperDoc version and provides the engine version to assistive technology. To regenerate the fictional Word fixtures, run `python3 scripts/build-fixtures.py` and review the fixture and round-trip results together.

## Run the public layout

```sh
npm run build:public
npm run preview:public
```

The landing page is at `/`, the sample editor at `/sample/`, and the local editor at `/open/`. The production build contains synthetic fixtures, declared license notices, and the public guide. The local emulator serves the same routes and headers without sending analytics.

## Local files

Choose a DOCX under 25 MB. Browser memory holds the open file until you download a copy or close the tab. A download preserves comments and leaves open revisions open. New changes and comments use the displayed reviewer name. Check the exported file in Word before relying on specific formatting, calculated fields, or pagination. Editing protection opens a supported protected file for viewing.

This build serves its code and fonts from the same site and disables the editor's telemetry. The local workspace contains no analytics or document upload endpoint. Documents and filenames remain in the browser, including during export.

## License

App source is AGPLv3. SuperDoc's DOCX Engine is included as a dependency and has [separate license terms](https://docs.superdoc.dev/resources/docx-engine-license/). The build retains relevant editor and engine notices. The UI font uses the [SIL Open Font License](public/fonts/OFL-Inter.txt).
