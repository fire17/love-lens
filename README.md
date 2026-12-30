# Love Lens

Open a compiler map, inspect possible calls and compare them with measured execution.

[Love Apps](https://github.com/fire17/love-apps) · [Love language and SDK](https://github.com/fire17/Love/tree/love/love)

## Try it

Build the maths example with the web viewer. Call times with 6 and 9. Explain which evidence is static and which was measured.

From this checkout, with the prerequisites below in place, run

```sh
cd example && ../love web maths
```

Supply a matching compiler and store. Native counters need LLVM tools. Keep private maps and local process reports on-device.

Place the **lovec** executable and its matching **std-store/** next to the [love](love) launcher. Build the counter decoder with `lovec build lens --target wasm32-unknown --release --emit cdylib -o lens.wasm`. The matching [compiler changes](https://github.com/fire17/Love/tree/love/compiler) live in the language project. The SDK and native executables are separate.

The Love compiler fork produces a companion named **OUTPUT.love-map.json** for regular writable native and WebAssembly builds. Compiler output uses the fork's current .blood suffix. A map describes application functions selected for linking, source basenames and line numbers, target, and compiler-resolved links before optimization. It excludes standard-library rows, argument values, source bodies, runtime data and absolute source paths. Treat the map as development metadata. Function names and structure may still be private.

The full macOS arm64 development kit uses the compiler, its matched standard store, a Love counter decoder compiled to Wasm, a local CLI and viewer. Use a local Node installation and matching LLVM 20 tools. On this Mac the wrapper defaults to Homebrew's llvm@20 and lld@20 binaries. BLOOD_CC, BLOOD_WASM_LD and LOVE_PROFDATA override the paths.

## Default process view

On this Mac, run `love run pulse` from the example folder. While the program runs, the terminal shows a loopback address. Open it for the current RSS and CPU estimate, then select an internal function to follow a link. The process view runs the existing compiler command with its original build mode and arguments. It inspects only a direct child matching the workspace run cache. No changes to the program are required.

This view starts a local Node process and server. Sampling uses macOS process information when the viewer asks for an update. The graph is static. CPU and memory are process measurements and include no per-function timing. Unopened runs do no process sampling. Short programs may exit before you can attach, and standalone scripts and nonstandard cache layouts may have no usable map. Use `love live` for measured block counts or a saved report.

Use `LOVE_PORT=off` for the unwrapped compiler run, or `LOVE_NO_MAP=1` to also disable map generation. If stderr is redirected, the automatic runner keeps it clean unless LOVE_PORT is explicitly set. `LOVE_PORT=0` prints the temporary URL in that case. The viewer is local to this machine and stops when the compiler exits. Do not share private map data.

## Try two independent programs

From the kit directory, use a separate database per project. The examples contain no observability code.

```sh
cd example
../love live pulse
../love web maths
```

Open **last-run.love.html** after the native run or follow the temporary loopback address while the program is running. Select a bar with the scrubber, then follow the link from pulse.main to pulse.decide. A compiler link can be present even if an optimized function was inlined and has no independent counter.

Open **maths.wasm.love.html** and select times. Enter 6 and 9, press Run and inspect the count and the number 54. Only use numeric, import-free modules you trust in this playground. The host accepts numbers, not arbitrary pointers, memory layouts or BigInt containers. Modules requiring imports must be instantiated by their own host. The host can call observeInstance(instance.exports) from runtime.js, then invoke functions through the returned api. The same observer is used by Agent Wayz. The seen set and stats triples store group, attempted-call count and optional elapsed milliseconds. A wrapper sees host-to-module calls, not every internal jump. precision(true) enables timing and reset() clears the sample.

## Existing programs

```sh
love build PACKAGE --release --pgo=generate -o ./program
love observe ./program
```

Use LOVE_REPORT to select the destination HTML file and LOVE_PORT for a loopback port or off. The temporary live page exists only while the process is observed. A saved report holds the latest 240 samples. Native live observation uses macOS LLVM continuous counters. Other LLVM targets may report only at process exit and remain unverified. The visible values sum measured instrumented block counters. Sampling is approximate, subject to concurrent changes and inlining. It is not elapsed CPU time or an exact function-call count.

A regular build creates a static map without inserting measurement code. LOVE_NO_MAP=1 suppresses map creation. Frozen stores, standalone IR, unsupported entry paths or an unrelated existing file can prevent publication. Store a binary and map together and rebuild if they have been separated. Never use a stale map to identify a changed binary. Publishing a map is best effort and cannot make an executable build fail. Keep map files private.

Live native mode adds profile instructions, a process that samples llvm-profdata, a local-only viewer, and data processing. It has overhead. Ordinary deployments do not start the observer. In the Wayz comparison, entering the comparison page activates boundary counting. Timing requires an extra explicit switch. Observer history is not a causal debugger.

The source changes are in the sibling Love fork under compiler/drive/qv2, compiler/drive/build/product, love/lens, and love/tools/lens.

For long-lived native processes, LOVE_ON_DEMAND=1 reads the profile on requests to /samples and at exit. A hidden viewer suspends requests. This reduces sampling work while the LLVM instrumentation remains active.

## For agents

Start with the example above. Read the relevant source and tests before changing anything. Use a scratch directory for generated outputs and report the revision, platform and observed result. Ask before accessing personal data, using paid services or enabling persistent integrations.
