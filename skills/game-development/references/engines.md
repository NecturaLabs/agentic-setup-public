# Choosing the engine

## Contents

- Match, then suggest
- Research the version that will be used
- The engine's own agent tools
- Before the engine is final: create, build, capture and package with Godot, Unity, Unreal and Three.js; "A clip from play"; "Measuring a
  frame"

## Match, then suggest

The survey knows launchers, usual folders and unpacked copies, and it misses others (Steam, GameMaker, Defold, a renamed folder). Ask the
user before you call an engine missing.

Start with what is installed. Go through the brief and ask of each installed engine: does it reach every platform, can it draw the look
on the weakest device, does it carry the network or world size, can its editor run on this machine, and does the user know it? An
engine that is installed, known and good enough beats a better one that is neither.

**Suggest another engine only when no installed one fits**, and say which line of the brief rules them out. Ask one question: your
recommendation first, then at most three alternatives, each with what it makes easy, what it makes hard and what it costs.

| Engine | Suggest first for | Think twice for |
|---|---|---|
| **Unreal Engine** | Realistic or large 3D worlds, shooters and third-person games, cinematic light, networked action | 2D, phones, small downloads, the web (experimental in 5.9, without its large-scale geometry, shadow and ray tracing features), weak development machines (32 GB of memory and 8 GB of video memory recommended) |
| **Unity** | Mobile, stylized 3D, 2D and 3D in one project, many platforms, XR | Terms that change with company revenue; consoles need a paid plan |
| **Godot** | 2D, small and mid-size 3D, open source, light machines, fast starts | High-end 3D; consoles go through porting companies; projects in C# cannot be exported to the web |
| **Three.js** | Games that live on a web page, instant play from a link, small 3D scenes, custom rendering | Everything an engine brings and it does not: editor, physics, animation tools, consoles |
| **Others** | 2D on the web: Phaser, or PixiJS as a renderer. 3D on the web with an editor or more built in: PlayCanvas, Babylon.js. Pure 2D: GameMaker, Defold. Code-only in Rust: Bevy | Smaller communities, and models know their current versions less well |

Web libraries need no installation, so they count neither as installed nor as missing. Read on 2026-12-29. Versions, prices and terms move:
check the vendor's own page before you quote one, and tell the user about any royalty, seat price or revenue limit before they choose.

Installing an engine is the user's step. Give the official source, the download size, the licence they accept, and the command where
there is one.

## Research the version that will be used

First look up the engine's **newest stable release** and compare it with the installed one. Where a newer one exists, tell the user what it
would bring this game, what it risks (plugins, a very fresh release, a large download) and which you recommend. A new project is the
cheapest moment to move up.

Models remember older versions, and every later choice rests on this one. Before choosing techniques, read about the exact installed or
chosen version, in this order: release notes, the vendor's documentation for that version, its source or headers, its issue tracker,
then talks and articles from this year. Write into `docs/research.md`, each finding with its date and link:

- **What is new and production-ready** that this game could use, and which older way it replaces.
- **What is experimental, deprecated or removed.** An experimental feature needs a reason, a test on this machine and a fallback.
- **What each target platform lacks**, from the feature tables: graphics API, ray tracing, texture formats, memory.
- **Agent and automation tools**: command line, headless mode, remote control, official plugins, test and profiling tools.
- **Known faults** on this operating system and graphics card.
- **How two or three games like this one were made**, where their developers told it.

Check every feature name that ends up in a plan against the installed version itself: its headers, its settings, its class list.

## The engine's own agent tools

Use these before writing your own. As read on 2026-12-29:

| Engine | Tools |
|---|---|
| Unreal | The built-in Unreal MCP plugin (experimental, 5.8 and later; local only and without a password, so never expose its port) with toolsets for the editor and for Fab, Epic's plugin for Claude Code, command-line tools for build, cook, tests and scripts |
| Unity | The official `unity` command line (`build`, `test`, `run`, `mcp`), Unity's plugin for coding agents |
| Godot | `godot --headless` with `--import`, `--script`, `--check-only`, `--export-release`; community MCP bridges, to be judged like any third-party code |
| Three.js | Documentation written for models (`threejs.org/docs/llms.txt`), the browser's own tools |
| Phaser, PixiJS, PlayCanvas, GameMaker | Official skills, MCP servers or a command line; look on the vendor's site |

## Before the engine is final

Make an empty project and prove the whole way on this machine: create, build, run without sound, capture a picture, and export or package
for the hardest platform in the brief. An engine that cannot do that here is not chosen yet. Paths and names are examples; the flags were
read on 2026-12-30 in Godot 4.7's help, Unity 6.7's manual and Unreal 5.9's source. Look at the picture: an empty scene is one color, a
failed one black.

**Godot.** Needs the export templates of the same version. `export_presets.cfg` in the project's folder:

```ini
[preset.0]
name="Web"
platform="Web"
runnable=true
export_filter="all_resources"
include_filter=""
exclude_filter=""
export_path="build/index.html"

[preset.0.options]
variant/thread_support=false
```

```sh
mkdir -p game/build game/shots && printf 'config_version=5\n[application]\nconfig/name="game"\nrun/main_scene="res://main.tscn"\n' > game/project.godot
printf '[gd_scene format=3]\n[node name="Main" type="Node2D"]\n' > game/main.tscn
godot --headless --path game --import
godot --path game --audio-driver Dummy --write-movie shots/f.png --fixed-fps 60 --quit-after 30   # draws, so it needs a display
godot --headless --path game --export-release "Web" build/index.html
```

**Unity.** `Unity` is the editor of the chosen version, for example under `~/Unity/Hub/Editor/<version>/Editor/`. Save this as
`game/Assets/Editor/Ci.cs`:

```csharp
using System.IO; using UnityEditor; using UnityEditor.Build.Reporting; using UnityEditor.SceneManagement; using UnityEngine;
public static class Ci {
  public static void Build() {
    if (!File.Exists("Assets/Main.unity"))
      EditorSceneManager.SaveScene(EditorSceneManager.NewScene(NewSceneSetup.DefaultGameObjects), "Assets/Main.unity");
    var target = EditorUserBuildSettings.activeBuildTarget;   // the one -buildTarget names
    var path = target == BuildTarget.WebGL ? "out/web" : target == BuildTarget.StandaloneWindows64 ? "out/desktop/game.exe"
      : target == BuildTarget.StandaloneOSX ? "out/desktop/game.app" : "out/desktop/game";
    var report = BuildPipeline.BuildPlayer(new[] { "Assets/Main.unity" }, path, target, BuildOptions.None);
    EditorApplication.Exit(report.summary.result == BuildResult.Succeeded ? 0 : 1);
  }
  public static void Capture() {
    EditorSceneManager.OpenScene("Assets/Main.unity");
    var target = new RenderTexture(1920, 1080, 24); var picture = new Texture2D(1920, 1080, TextureFormat.RGB24, false);
    Camera.main.targetTexture = target; Camera.main.Render(); RenderTexture.active = target;
    picture.ReadPixels(new Rect(0, 0, 1920, 1080), 0, 0); File.WriteAllBytes("shot.png", picture.EncodeToPNG());
    EditorApplication.Exit(0);
  }
}
```

```sh
Unity -batchmode -quit -createProject game -logFile -
Unity -batchmode -projectPath game -buildTarget WebGL -executeMethod Ci.Build -logFile -
Unity -batchmode -projectPath game -buildTarget Linux64 -executeMethod Ci.Build -logFile -   # or Win64, OSXUniversal
Unity -batchmode -projectPath game -executeMethod Ci.Capture -logFile -   # game/shot.png; never with -nographics, which cannot draw
```

**Unreal.** `UE` is the engine's folder. A project starts as a copy of one of its templates, here the empty one without code:

```sh
cp -r "$UE/Templates/TP_BlankBP" game && chmod -R u+w game && mv game/TP_BlankBP.uproject game/Game.uproject && rm game/Config/TemplateDefs.ini \
  && cd game
"$UE/Engine/Build/BatchFiles/RunUAT.sh" BuildCookRun -project="$PWD/Game.uproject" -platform=Linux -clientconfig=Development \
  -build -cook -stage -pak -archive -archivedirectory="$PWD/out"
"$UE/Engine/Binaries/Linux/UnrealEditor" "$PWD/Game.uproject" -game -RenderOffscreen -nosound -unattended \
  -ResX=1920 -ResY=1080 -benchmark -fps=60 -benchmarkseconds=3 -dumpmovie   # pictures in Saved/Screenshots
```

**Three.js.**

```sh
npm create vite@latest game -- --template vanilla-ts --no-interactive && cd game && npm install three && npm run build
npx vite preview --port 4173 &                      # stop it by its process number afterwards
npx playwright install chromium                      # once on this machine
npx playwright screenshot --wait-for-timeout=3000 http://localhost:4173 shot.png
```

### A clip from play

Three seconds at 60 pictures a second, from the game's own camera. **Godot** and **Unreal** write one picture for each frame with the
commands above: `--quit-after 180` and `-benchmarkseconds=3`, with the game's scene or map named. Turn pictures into a clip with
`ffmpeg -framerate 60 -pattern_type glob -i '<folder>/*.png' clip.mp4`.

**Unity**, as `game/Assets/Clip.cs`; the desktop build from above, started as `game/out/desktop/game -clip`, records and quits:

```csharp
using System.IO; using UnityEngine;
public class Clip : MonoBehaviour {
  int frame;
  [RuntimeInitializeOnLoadMethod] static void Begin() {
    if (!System.Environment.CommandLine.Contains("-clip")) return;
    Directory.CreateDirectory("shots"); Time.captureFramerate = 60; DontDestroyOnLoad(new GameObject("Clip", typeof(Clip)));
  }
  void LateUpdate() { if (frame < 180) ScreenCapture.CaptureScreenshot($"shots/{frame++:D4}.png"); else Application.Quit(); }
}
```

**Three.js**, as `clip.mjs` beside the running preview, after `npm install playwright && npx playwright install chromium ffmpeg`; `node
clip.mjs` writes a video into `shots`:

```js
import { chromium } from 'playwright';
const browser = await chromium.launch();
const context = await browser.newContext({ recordVideo: { dir: 'shots' } });
const page = await context.newPage(); await page.goto('http://localhost:4173'); await page.waitForTimeout(3000);
await context.close(); await browser.close();
```

### Measuring a frame

The same 600 frames in each engine, in the scene and on the machine that matter, without a frame limit. The median is the cost, the 99th
of a hundred the stutter. Count the second run: the first also compiles shaders. For one technique, run it with and without: the
difference is its cost.

**Godot**, as the autoload `FrameLog` (`[autoload]` in `project.godot`: `FrameLog="*res://frame_log.gd"`). Without a window (`--headless`)
nothing is drawn, so such a run proves only that the script works:

```gdscript
extends Node
var ms: Array[float] = []
var last := Time.get_ticks_usec()

func _process(_delta: float) -> void:
	var now := Time.get_ticks_usec()
	ms.append((now - last) / 1000.0)
	last = now
	if ms.size() == 600:
		ms.sort()
		print("median %.2f ms, 99th %.2f ms" % [ms[300], ms[594]])
		get_tree().quit()
```

```sh
godot --path game --audio-driver Dummy --disable-vsync --max-fps 0 res://main.tscn
```

**Unity**, as `game/Assets/FrameLog.cs`; it starts by itself in a desktop build and writes to the player's log (`-logFile -`):

```csharp
using System.Collections.Generic; using UnityEngine;
public class FrameLog : MonoBehaviour {
  readonly List<float> ms = new();
  [RuntimeInitializeOnLoadMethod] static void Begin() => DontDestroyOnLoad(new GameObject("FrameLog", typeof(FrameLog)));
  void Awake() { QualitySettings.vSyncCount = 0; Application.targetFrameRate = -1; }
  void Update() {
    ms.Add(Time.unscaledDeltaTime * 1000);
    if (ms.Count < 600) return;
    ms.Sort(); Debug.Log($"median {ms[300]:F2} ms, 99th {ms[594]:F2} ms"); Application.Quit();
  }
}
```

**Unreal** writes a table with game thread, render thread and GPU time to `Saved/Profiling/CSV`:

```sh
"$UE/Engine/Binaries/Linux/UnrealEditor" "$PWD/Game.uproject" -game -RenderOffscreen -nosound -unattended -ResX=1920 -ResY=1080 \
  -ExecCmds="t.MaxFPS 0, r.VSync 0" -csvCaptureFrames=600 -ExitAfterCsvProfiling
```

**Three.js**, in the page's console. The browser keeps to the screen's rate, so this shows missed frames; the cost inside a frame is in the
browser's performance recording:

```js
await new Promise(done => { const ms = []; let last = performance.now(); requestAnimationFrame(function step(now) {
  ms.push(now - last); last = now; if (ms.length < 600) return requestAnimationFrame(step);
  ms.sort((a, b) => a - b); done(`median ${ms[300].toFixed(2)} ms, 99th ${ms[594].toFixed(2)} ms`); }); })
```
