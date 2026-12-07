# Folio

Folio is a desktop app for learning English from what you read and watch. Select a word on a page or a line of video captions, check what it means in that sentence, and save it. The next day, Folio brings the sentence back so you can try reading it on your own.

## Downloads

| Platform | Folio 0.7.1 |
| --- | --- |
| Windows 64-bit | [Portable ZIP](https://github.com/zazedwhwhy/bilingual-translator-next/releases/download/v0.7.1/Folio-Learn-0.7.1-win-x64.zip) |
| macOS on Apple silicon or Intel | [Universal disk image](https://github.com/zazedwhwhy/bilingual-translator-next/releases/download/v0.7.1/Folio-Learn-0.7.1-macOS-universal.dmg) |

Both downloads include the offline English–Chinese dictionary and the Folio browser companion 0.6.0 for Chrome and Edge. The app interface is in Simplified Chinese. The Mac download is ad-hoc signed and has not been notarized by Apple. See the [setup guide](desk/README.md) for installation, pairing and data transfer.

## From a page to a lesson

1. Select a word or phrase. Press **Alt+Shift+J** on Windows or **Option+Shift+J** on Mac to open the study card. You can also use the selection's context menu. On a supported video, open the card while an English caption is visible to keep its timestamp.
2. Save the meaning that fits the sentence. If you already use FluentRead, its popup can send the displayed translation to Folio. You can save a sentence with its meaning blank and fill it in later.
3. Open the daily lesson to recall the meaning, listen again, or practise using an expression. Each meaning has its own review date. Another example of a meaning you already know adds a source to that card. Folio saves unfinished answers so you can pick up where you stopped.

The library also supports source-based review, spelling, writing practice and a weekly history of your answers. Lookup and scheduled review work offline. For explanations or semantic grading, connect your own DeepSeek or OpenAI account. Google Cloud Translation can suggest a missing meaning. The desktop keeps API keys in memory for the current session.

## Development

Use Node.js 24 and npm. Run the following commands from the repository root.

```sh
npm ci
npm --prefix desk ci
npm test
npm --prefix desk run check
```

Build on the target OS with `npm --prefix desk run package:win` or `npm --prefix desk run package:mac`. The desktop and browser clients share the learning logic in `src/learning/`. The browser helper shipped with Folio is built from `desk/browser/`.

### Version history

The [v0.7.1 release](https://github.com/zazedwhwhy/bilingual-translator-next/releases/tag/v0.7.1) identifies the source for both desktop downloads. To start a fix from that version, run `git switch -c fix/folio-0.7.1 v0.7.1`. The tag `folio-windows-0.7.1-baseline` marks the last Windows development commit before the Mac port. Export your learning library before trying an older application version.

This repository also contains Bilingual Translator Next, the earlier extension for translating pages, documents and subtitles. Its separate [v0.4.0 release](https://github.com/zazedwhwhy/bilingual-translator-next/releases/tag/v0.4.0) remains available.

## License

Folio is distributed under the [MIT License](LICENSE). The bundled dictionary retains its [ECDICT license](desk/data/LICENSE-ECDICT.txt). See the [third-party notices](src/vendor/LICENSES.txt) for the translation extension's dependencies.
