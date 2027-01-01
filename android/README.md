# Comedy Chat for Android

Comedy Harness on a phone, for chats only. It is not a second program: the app holds the same `server.js` and the same page (`public/`) as the desktop app, so an improvement there is one here, too.

## How it works

An Android app may show a web page, and that is what this one does. A PC runs `server.js` in Node and the page in a browser. A phone has no Node, so both run in the web view (Android's built-in Chrome):

| Part | What it does |
|---|---|
| `web/page.js` | runs first on the page: marks it as a phone (`html.phone`) and sends what it asks the server to `engine.js`, in a hidden frame. There is no port. |
| `web/engine.js` | runs `server.js` in that frame, in the same way for every request |
| `web/node/*` | stand-ins for Node's modules: files, streams, checksums, packing, requests. They give what Node gives; `comedy-chat-parts.test.mjs` compares the two. |
| `java/…/Phone.java` | the little that needs Android itself, all through one function, `call(what, details)`: files in the app's own folder, the network's addresses, opening a link |
| `java/…/Net.java` | requests to the internet and to the PC (a web page may not ask any server it likes). Each has a thread of its own, and the page asks for what is new: a stream of the web view that waits for a silent address holds one of the few threads that read the app’s own files, too |
| `java/…/Knock.java` | who opens at a list of addresses, all tried at once: how the app finds the PC |
| `java/…/Lock.java` | locks API keys with a key that Android keeps and never hands out |
| `java/…/Saves.java` | "Save as" for Export All and other files |
| `java/…/Files.java` | hands a file over to another app (Open, Share), and takes the camera's photo. Only two folders of the app, and only for an app that was given the address |
| `java/…/Work.java` | keeps an answer going while you are in another app, and says in a notification when it is done |
| `java/…/Speaker.java` | the phone's own voices, for a spoken line in a sound (`lib/media/sound/speech.js`) |
| `public/phone.js`, `public/phone.css` | what differs on a phone: which commands, tools and settings there are, and what a text says where the PC version names the PC |
| `public/phoneways.js` | what a PC does with keys, a mouse and folders, the way a phone does it: the menu of a chat's name, ⋮, the camera, a swipe, Share in both directions, a line above the box while you edit a message |
| `lib/media/renderphone.js` | draws the pictures the AI makes (`create_image`), in the server's own frame. A PC has a hidden browser for that (`renderhost.js`). Videos and 3D are left to the PC |
| `public/pcpane.js`, `lib/pclink.js` | Settings → Your PC: finds the PC on the same Wi-Fi and uses its models |
| `lib/phoneupdate.js` | is there a newer version? No store tells the app, so it looks at GitHub's newest release when it opens, when you come back to it, and every ten minutes while it is open. The Update button gets the file inside the app and checks it against `SHA256SUMS`, and Android asks you before it installs it |
| `lib/phone.js`, `lib/phonemodels.js` | the PC's side of that. It lets a paired phone talk to the models, and nothing else. |

Pages and pictures an AI made run in frames of their own and see the object `ComedyPhone`, too. So `call` wants a key that only the first script of the page gets, once (`claim`).

## Build it

Needs a JDK (17 or newer) and three packages of Google's Android SDK: `platform-tools`, a `platforms;android-…` and a `build-tools;…`. No Gradle, and no packages from anywhere else.

```bash
node android/build.mjs      # dist/comedy-chat-<version>-android.apk, signed with a key made locally
adb install -r dist/comedy-chat-<version>-android.apk
```

`ANDROID_HOME` says where the SDK is when it isn't in one of the usual places.

## The release and its key

Every release has the app beside the setups for computers (the `android` job in `.github/workflows/build.yml`). It is signed with a key of its own. Android takes an update only when it is signed with the same key as the version before, so a lost key means that everybody has to remove the app, with their chats, and install it anew.

- **The original** is on the maintainer's PC, never in the repository.
- **A copy** is on GitHub, as the secrets `ANDROID_KEYSTORE` (the file as base64) and `ANDROID_KEYSTORE_PASSWORD` of the environment `android-release`. Only `main` and version tags may use that environment, so no pull request can read them.
- **The right one?** `SIGNED_BY` in `files.mjs` is the SHA-256 of its certificate, which is public. `build.mjs` throws a release away that another key has signed.
- To sign one here: `COMEDY_ANDROID_KEYSTORE` (the file) and `COMEDY_ANDROID_KEYSTORE_PASSWORD`.

An app signed on your PC for trying it out and one from a release can't replace each other: remove the one, then install the other. That deletes its chats.

**Google's developer verification:** since 30 September 2026, app stores in Brazil, Indonesia, Singapore and Thailand may only offer apps of developers who are registered with Google; more countries follow from January 2027. Files that somebody downloads and installs by hand are not covered yet, but Google says it wants to include them. Then this app has to be registered with this key, or people need Android's way for unregistered apps, which takes a day once. `adb install` always works. See [developer.android.com/developer-verification](https://developer.android.com/developer-verification).

## Try it without a phone

```bash
node android/dev.mjs        # the phone's version in a browser on a PC; this program plays Android
node --test scripts/checks/comedy-chat.test.mjs scripts/checks/comedy-chat-parts.test.mjs
```

## What to know before a change

- **One file for each side.** `bundle.mjs` puts the page's modules into one file, and the server's into another. Android takes 20 to 30 ms for each file, and there are about 640: the start took 27 seconds, and takes less than 10 now.
- **No other programs.** `child_process` answers as on a PC where the program isn't there. A feature that needs one is left out in `public/phone.js`.
- **A new Node function in `server.js` or `lib/`** needs its stand-in here. When one is missing, the check above says so, because the server doesn't start.
- **A new text that names the PC** needs a phone's version in `PHONE_WORDS` (`public/phone.js`), in all ten languages.
- **Android stops an app in the background** after a moment. While an answer is being written, `Work.java` holds it: the page says when one begins and ends (`working` in `web/engine.js`).
- **Every text that says "Comedy Harness" says "Comedy Chat" here by itself** (`phoneName` in `public/phone.js`), in every language. One that means the program on the PC says "PC".
- **What the page gets from the server's frame** is made of that frame's classes: `instanceof Blob` is false for its files.
- **Plain HTTP goes to the own network only** (`pcAddress` in `lib/pclink.js`), and only after somebody said yes to that PC.
