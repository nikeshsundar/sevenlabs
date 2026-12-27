<div align="center">

<img src="docs/banner.png" width="100%" alt="Calliope. Reads anything aloud. Also in your own voice. Ten marble heads stand on coloured columns that rise and fall like sound bars.">

<br><br>

**A voice studio for your PC and your phone. Paste a text or open a book, and it is read to you.**<br>
On the PC, give it a few seconds of your own speech, and it reads as you. No account, no credits to buy, and it works without the internet.

**[watch it](#watch-it)** &nbsp;·&nbsp; **[on a phone](#on-an-android-phone)** &nbsp;·&nbsp; **[on a PC](#get-it)** &nbsp;·&nbsp; **[the voices](#the-voices)** &nbsp;·&nbsp; **[your own](#your-own-voice)** &nbsp;·&nbsp; **[dictate](#talk-instead-of-typing)** &nbsp;·&nbsp; **[how it works](#how-it-works)** &nbsp;·&nbsp; **[what to expect](#what-to-expect)**

![Free](https://img.shields.io/badge/price-%240-ff6b4a?style=flat-square&labelColor=161310)
![Windows 10 and 11](https://img.shields.io/badge/windows-10%20%2F%2011-ffb726?style=flat-square&labelColor=161310)
![Android 8 or newer](https://img.shields.io/badge/android-8%2B-8fd14f?style=flat-square&labelColor=161310)
![Works offline](https://img.shields.io/badge/internet-not%20needed-2fbf71?style=flat-square&labelColor=161310)
![No NVIDIA card](https://img.shields.io/badge/nvidia%20card-not%20needed-6fa8ff?style=flat-square&labelColor=161310)
[![MIT license](https://img.shields.io/badge/code-MIT-a78bfa?style=flat-square&labelColor=161310)](LICENSE)

</div>

## Watch it

<a href="docs/calliope.mp4?raw=true"><img src="docs/calliope.webp" width="100%" alt="Thalia, a marble head on red, reads a text while sound bars rise behind her. The voice changes to Musaeus and the whole window turns orange. On the Voices page, Linus and Urania say hello. Then Asha, an invented voice, speaks Tamil."></a>

<div align="center">

**[▶ Hear it: the same film with sound](docs/calliope.mp4?raw=true)** (20 seconds, a 2 MB download)

<sub>This is the app itself, filmed frame by frame. Every voice in it was made by Calliope on a laptop. Waiting times are cut out.</sub>

</div>

## What it does

- **Speak.** Paste a text and listen while a marker follows along. Click any line to hear it, have one line said again, save it all as a WAV file.
- **Clone.** Record ten to twenty seconds, or give it a recording. It looks for the best six seconds by itself.
- **Invent.** A *grey-haired woman with a deep voice, speaking British English*. She belongs to nobody, and every try is somebody new.
- **Dictate.** Hold a key in any program, talk, let go. Your words are typed where the cursor is.
- **Transcribe.** Drop a recording or a video and get text or subtitles, with the time of every sentence.
- **Read books.** On the phone, open a PDF, an e-book or a web page, and it goes on where you stopped.

| | PC | Android |
|---|:-:|:-:|
| Read a text aloud, save the sound | ✓ | ✓ |
| Get text from a recording | ✓ | ✓ |
| Natural voices, American and British | | ✓ |
| Books, web pages, photos of a page, lock screen | | ✓ |
| Your own voice, invented voices | ✓ | |
| Dictate into any program | ✓ | |

## On an Android phone

<img src="docs/phone.webp" width="100%" alt="Three pictures of the app. Iris reads a text while a green marker follows. The Voices page shows tiles named Iris, Orion, Daphne, Helios, Sara and Sky. Thalia, a marble head on red, reads a chapter of a book.">

It speaks **English, with an American or a British accent**. You need Android 8 or newer and a 64-bit ARM processor, which nearly every phone of the last years has.

### Three kinds of voices

| | How they sound | What they need |
|---|---|---|
| **15 natural voices** | Like a person who reads to you, with pauses to breathe | 350 MB once, and best a phone with 6 GB of memory or more |
| **12 house voices** | Small and quick. They can laugh | 129 MB once |
| **8 studio voices** | They laugh, whisper and follow directions like `[as if telling a secret]` | The internet, and a [key of your own](https://aistudio.google.com/apikey) from Google |

The natural and the house voices speak on the phone itself, without the internet. The studio voices speak on Google's computers with Gemini: Google gets the text that they read, and decides how much is free.

| The natural voices | Women | Men |
|---|---|---|
| **American** | Iris, Daphne, Sara, Sky, Selene | Orion, Helios, Hektor, Jason, Kronos |
| **British** | Athena, Phoebe | Castor, Nestor, Perseus |

### What it can do

- **Books.** Open a PDF, an e-book (EPUB), a text file or a web page. It finds the chapters, goes on to the next one by itself and remembers where you stopped.
- **A photo of a page.** Take one, and it reads what is written there.
- **Feelings.** Write `[excited]`, `[whispers]`, `[laughs]` or `[pause]` into the text, or choose them under *Feelings*. The natural voices cannot laugh.
- **Share.** Select words in any app, or share a text, a link or a file, and choose *Read aloud with Calliope*.
- **Lock screen and earphones.** Pause, go on, one line back or ahead.
- **Get text from a recording,** or record something right there. This model is another 488 MB, and only comes when you ask for it.
- **Small files.** What you save is M4A, about a tenth of a WAV.

What you write, open, photograph or record stays on the phone, except for the text that you give to a studio voice. The internet is only used to fetch the voices and the model for recordings, to open a web page that you ask for, and for the studio voices. Copy-protected e-books and PDFs that are only pictures cannot be opened.

### Get the app

There is no ready-made download here yet, so the app is made on a PC. Follow [the steps for the PC](#get-it) up to `npm install`, install a JDK (17 or newer) and the Android SDK, set `ANDROID_HOME`, and run:

```powershell
npm run android    # makes dist/calliope.v2.3.apk
```

Bring that file to the phone and open it. Android asks whether this source may install apps. Say yes. The first start fetches the house voices, and the natural ones are under **Voices**.

The first time, this also makes a key in `android/calliope.jks`, with its password in `android/key.properties`. Keep both safe and private: a phone accepts a new version only with the same key.

## The voices

<picture><source media="(prefers-color-scheme: dark)" srcset="docs/voices-dark.webp"><img src="docs/voices-light.webp" width="100%" alt="The Voices page: ten marble heads, each on its own colour, with names like Thalia, Orpheus and Homer."></picture>

On the PC, five women and five men come with it, and two strong ones mixed from them, Atlas and Hera. Each speaks 31 languages. Press one to hear it. From then on it reads for you, and the whole window takes its colour.

## Your own voice

<picture><source media="(prefers-color-scheme: dark)" srcset="docs/maker-dark.webp"><img src="docs/maker-light.webp" width="100%" alt="The same page further down. Read a short text aloud to record your voice, or fill in a sentence to invent one: a young woman with a normal voice, speaking Indian English."></picture>

Your voice, or one you invent, speaks **646 languages**, Tamil, Hindi, Telugu, Malayalam, Kannada and Bengali among them. Also the ones you don't speak yourself.

**It checks its own work.** After every line, a second model listens and writes down what it heard. If a word is wrong, the line is said again, up to three times. If it is still wrong, Calliope underlines it and tells you what it heard, instead of hoping that you won't notice.

> Clone your own voice, or one whose owner said yes. Calliope asks before it keeps a voice.

## Talk instead of typing

<picture><source media="(prefers-color-scheme: dark)" srcset="docs/dictate-dark.webp"><img src="docs/dictate-light.webp" width="100%" alt="The Dictate page, with the keys Ctrl, Alt and Space drawn as real keys."></picture>

Hold <kbd>Ctrl</kbd> + <kbd>Alt</kbd> + <kbd>Space</kbd> anywhere, say it, let go. A short tap keeps listening until the next tap. You can choose other keys.

## Get it

This is for the PC. For a phone, see [above](#get-the-app).

You need Windows 10 or 11, 16 GB of memory, 10 GB of free disk space, and three free programs: [Node.js](https://nodejs.org) 22.12 or newer, [Git](https://git-scm.com/download/win) and [uv](https://docs.astral.sh/uv/getting-started/installation/).

```powershell
git clone https://github.com/nikeshsundar/sevenlabs.git
cd sevenlabs
npm install
npm run models    # once: 3.3 GB of voices and ears
npm start
```

That gives you the twelve voices, dictation and transcribing. **For your own voices, one more step:**

```powershell
npm run build:voice    # once: fetches a compiler and builds the cloning engine
```

That took four minutes on the laptop below. It installs nothing, and the engine is made for your processor.

<details>
<summary><b>Never opened a terminal before? Step by step</b></summary>
<br>

1. Install [Node.js](https://nodejs.org) (the big **LTS** button) and [Git for Windows](https://git-scm.com/download/win). The defaults are fine on every screen.
2. Press <kbd>Win</kbd> + <kbd>R</kbd>, type `powershell`, press <kbd>Enter</kbd>. Paste this to install uv:
   ```powershell
   winget install astral-sh.uv
   ```
3. **Restart the computer.** Skipping this is the usual reason why the next step fails.
4. Open PowerShell again and paste the lines from above, one after another.

Leave that window open while you use Calliope. To start it another day: `cd sevenlabs`, then `npm start`.

</details>

<details>
<summary><b>If something went wrong</b></summary>
<br>

| What you see | What to do |
|---|---|
| `npm is not recognized` | Install Node.js, then restart the computer |
| `Is uv installed?` | Install uv, open a new terminal, run `npm run models` again. What is already there is kept |
| Nothing happens for a minute | The first start is slow while your virus scanner looks at the new files |
| *The voices are not here yet* | Run `npm run models` |
| *Your own voices need a program that is built once* | Run `npm run build:voice` |
| A house voice *does not speak* your language | They know 31. A voice you make yourself does |
| The keys for dictation do nothing | Another program has them. Choose others on the Dictate page |
| Dictated words are copied, not typed | That program runs as administrator, and Windows protects those. Paste with <kbd>Ctrl</kbd> + <kbd>V</kbd> |

</details>

<details>
<summary><b>Make a folder that runs without a terminal</b></summary>
<br>

```powershell
npm run package    # makes dist/win-unpacked, 3.5 GB
```

Start `Calliope.exe` in it. The folder can be moved anywhere and needs nothing else.

</details>

## What to expect

Measured on a PC: a laptop with an Intel i5-13420H and the graphics that are built into it.

| | |
|---|---|
| A house voice starts to speak | after about 2 seconds |
| Your own voice | about 4 seconds of work for each second of speech |
| The same, set to *Quicker* | about 2.6 seconds, with more slips |
| Dictated words appear | about 1 second after you let go |
| English, 40 people reading | 2.6% of words wrong |
| Hindi and Tamil, 8 recordings each | 9% and 6% of letters wrong |

**And honestly:**

- Your own voices are slow to make. You wait a little for quality.
- The Android app is new and has hardly been tried on real phones. If something breaks, [open an issue](https://github.com/nikeshsundar/sevenlabs/issues) and say which phone you have.
- Calliope is not connected with ElevenLabs. Their newest voices still sound better than anything that was tried here on a normal laptop or made for a phone. What you get here is free, offline and yours.
- Languages from outside Europe are written down without punctuation.
- One text, one language: it does not mix them within a recording.
- It does not dub videos yet.

## How it works

```mermaid
flowchart LR
  text["Your text"] --> lines["Cut into lines"]
  lines --> which{"Whose voice?"}
  which -- "house" --> house["Supertonic 3<br/>on the processor"]
  which -- "yours" --> own["OmniVoice<br/>on the graphics chip"]
  own --> ear["A second model<br/>listens"]
  ear -- "a word is wrong" --> own
  ear -- "all words are right" --> sound["Sound"]
  house --> sound
```

- **It speaks at a human pace.** Its pace was set by timing recordings of 72 people reading English, Tamil and Hindi. *Normal speed* is a little calmer than they are.
- **Your voice comes from whole sentences.** A sample that stops in the middle of one makes the voice finish it before every line. So Calliope picks complete sentences, without an "uh" in them.
- **Hindi stays in Hindi letters.** The listening model likes to write it in Urdu script. Calliope holds it to one alphabet.
- **A crash stays small.** The big engine is a program of its own. If it falls over, one line fails and the next one starts it again.

## Your voice stays yours

- **Nothing you say, write or record leaves the PC.** On the phone it is the same, unless you connect a studio voice. There is no server, no account and no telemetry. After the setup you can pull out the network cable.
- **The microphone is on** only while you record or dictate.
- **Your voices are plain folders** in `%APPDATA%\calliope\voices`. Delete one in the app and it is gone.

## For developers

```powershell
npm run dev          # run it, and start again on every change
npm test             # quick tests, a few seconds
npm run test:live    # the real models, about 8 minutes
npm run test:app     # after a build: the real app, with a pretend microphone
npm run android      # the app for phones, see above
npm run film         # makes the film above again, needs ffmpeg
```

| Where | What |
|---|---|
| `src/shared` | Everything that can be tested without a model: cutting text, pace, comparing words |
| `src/main` | Windows, files, the hotkey, and the loop that listens to its own lines |
| `src/engine` | `house.ts` for the everyday models, `studio.ts` for the voice that can be cloned |
| `src/renderer` | The pages, without a framework |
| `android` | The app for phones, in Java. It shows the same pages |
| `native` | The program around the cloning engine, in C++ |
| `scripts` | Getting the models, building the engine, cutting out the marble heads |
| `bench` | The measurements behind the choices |

`npm run test:live` and parts of `npm run test:app` need real recordings, which are not in here: `python bench/fleurs.py bench/out/fleurs 40 en_us ta_in hi_in` fetches the public ones, and building the voice engine brings the pretend microphone.

Set `CALLIOPE_TRACE=1` to see every try of a line and what was heard.

## Thanks to

| | |
|---|---|
| [Supertonic 3](https://github.com/supertone-inc/supertonic) | The house voices. Weights: Open RAIL-M, so don't pretend to be somebody, and say that a machine speaks |
| [Kokoro](https://huggingface.co/hexgrad/Kokoro-82M) | The natural voices on phones. Weights: Apache 2.0 |
| [misaki](https://github.com/hexgrad/misaki) and [g2p_en](https://github.com/Kyubyong/g2p) | How the natural voices say English words: rules, `variants.json` and `british.txt.gz` from the first, `letters.bin` from the second, made smaller. Both [Apache 2.0](licenses/Apache-2.0.txt) |
| [OmniVoice](https://github.com/k2-fsa/OmniVoice) and [omnivoice.cpp](https://github.com/ServeurpersoCom/omnivoice.cpp) | Your own voices. Weights: CC BY-NC, so **not for anything that earns money** |
| [Parakeet](https://huggingface.co/nvidia/parakeet-tdt-0.6b-v3) | Listening, for Europe (CC BY 4.0) |
| [Omnilingual ASR](https://github.com/facebookresearch/omnilingual-asr) | Listening, for everybody else (Apache 2.0) |
| [DPDFNet](https://github.com/ceva-ip/DPDFNet) | Takes room noise out of voice samples (Apache 2.0) |
| [sherpa-onnx](https://github.com/k2-fsa/sherpa-onnx) | Runs most of them (Apache 2.0) |
| [PDF.js](https://github.com/mozilla/pdf.js), [Readability](https://github.com/mozilla/readability), [Tesseract.js](https://github.com/naptha/tesseract.js) and [fflate](https://github.com/101arrowz/fflate) | Books, web pages and photos on the phone (Apache 2.0, and MIT for the last) |
| [The Met](https://www.metmuseum.org/art/collection) | The marble heads, from its Open Access collection (CC0). They are gods, athletes, a queen and an orator, and not the people they are named after here |
| [Bricolage Grotesque](https://github.com/ateliertriay/bricolage) | The letters (OFL 1.1) |

---

<div align="center">

Made by [nikeshsundar](https://github.com/nikeshsundar) &nbsp;·&nbsp; code under [MIT](LICENSE) &nbsp;·&nbsp; if it reads you a good story, [leave a star](https://github.com/nikeshsundar/sevenlabs)

<sub>Calliope was the muse with the beautiful voice.</sub>

</div>
