# Doppio

A checker for Lean export files. By its authors' words, an experimental, unsupported research
preview.

- Source: https://github.com/leanprover/doppio, commit `519cff12133ef034313107a7b46c8822be52f905`,
  path `checker/bin/doppio`
- SHA-256: `ad803a392c206e5ace44983dac0fac5e2b6b59371b280e47b41e69c58fa17bfa`
- Size: 4,997,416 bytes
- Runs on x86-64 Linux only.

The file `doppio` has no execute permission on purpose: the gate makes its own executable copy.
The gate compares its hash with `src/gate/pins.ts` on every run that starts it.

The program holds data tables of con-leche, under the licence in `LICENSES/con-leche-LICENSE`. The
other licences that `THIRD-PARTY-NOTICES.md` names belong to the proof's sources, which are not
copied here.

This kit has not checked Doppio's theorem itself.

## Replacing it

Read the theorem's text at the new commit. Then put in the new file and change the hash in
`src/gate/pins.ts` in the same commit.
