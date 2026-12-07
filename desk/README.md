# Folio desktop guide

## Install

**Windows.** Extract the entire ZIP to a folder you intend to keep. Open `Folio.exe`. Leave the `resources` folder next to the executable.

**Mac.** Open the universal DMG, drag Folio into Applications, and launch the installed app. The same disk image works on Intel Macs and Macs with Apple silicon.

Folio opens a small window in the lower-right corner. Its second button opens the full learning desk. You can return to the compact window from the top of the desk. Closing the window lets you keep the companion and reminders running in the background. Open the app again, or use its Windows notification-area icon or Mac menu-bar menu, to return.

## Pair Chrome or Edge

1. In the learning desk, open the browser connection panel near the bottom of the sidebar. Use the first button to open the companion folder. On Mac this publishes the extension to a stable folder outside the signed app.
2. Open `chrome://extensions` or `edge://extensions`, enable **Developer mode**, and choose **Load unpacked**. Select the folder containing the companion's `manifest.json`. In the Mac file chooser, press **Command+Shift+G** and enter `~/Library/Application Support/Folio Reading Desk/browser-companion`. On Windows the folder is `resources/app/browser-companion` under the unpacked app.
3. Copy the pairing code from the learning desk, open the Folio extension, and paste it into the desktop connection field. Keep Folio running. The connection panel shows the companion version and the last successful check.

Select text and open the study card with **Alt+Shift+J** on Windows or **Option+Shift+J** on Mac. The browser popup shows the assigned shortcut. The right-click menu also works. For FluentRead popup capture, turn it on in the Folio companion and approve its website permission, then reload the page. To save a video excerpt, show English captions on YouTube or a video with a readable HTML text track. Folio keeps the source and its playback time.

When updating the helper on Mac, click the button that opens its folder again. On Windows, install the new helper files into the folder your browser already loads. Reload the extension and refresh open study pages. Reusing the folder preserves the extension ID and pairing.

## Study and back up

A card holds one meaning, its original sentence and its sources. A capture with no meaning stays pending. Confirm a meaning to start its review schedule. Daily lessons start locally and can resume an unfinished answer. You can also use source review to revisit several expressions from one article or video.

The settings panel controls daily workload, reminders and launch at sign-in. Desktop notifications depend on system notification settings. Extra explanations, generated questions and semantic grading use the AI provider you connect. Provider charges apply.

Export a JSON backup from the library before switching computers or installing an older release. Import it into the new desktop app. An empty library restores the backup. An existing library can merge matching meanings and prompt for ambiguous ones. Pair the browser again on the new machine. Keep personal backups and pairing codes outside the source repository.
