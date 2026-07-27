# Finite Field Atlas

Finite Field Atlas is an offline Windows desktop application for exploring finite
fields, their subfield lattices, Conway generators, Kronecker bases, embeddings,
and multiplication matrices.

The application began as an interactive browser visualization. This repository
packages the same interface with [Tauri](https://tauri.app/) so that it can be
installed and used as an ordinary Windows application.

## Download for Windows

Open the repository's **Releases** page and download:

`Finite-Field-Atlas-Setup-1.0.0.exe`

Run the installer, then launch **Finite Field Atlas** from the Start menu. The
finite-field calculations and bundled LaTeX rendering run locally.

The application requires Microsoft Edge WebView2. It is included with current
Windows 10 and Windows 11 installations; official release builds can also bundle
the WebView2 offline installer.

## Features

- Construct \(\mathbb F_{p^r}\) from its Conway polynomial.
- Explore the complete lattice of subfields \(\mathbb F_{p^d}\), where \(d\mid r\).
- Select saturated subfield chains directly from the lattice.
- Compare Conway power bases and path-induced Kronecker bases.
- Display multiplication matrices in ambient and subfield-adapted bases.
- See proper-subfield elements as repeated diagonal blocks.
- Add, multiply, and invert elements using generator powers or polynomial
  representatives.
- Visualize up to \(2^{16}\) field elements interactively.

## Project structure

```text
app/FiniteFieldLab.tsx   finite-field algorithms and interactive interface
app/globals.css          visual design and responsive layout
src/main.tsx             standalone desktop entry point
src-tauri/               native Tauri application
installer/               Windows installer definition
tests/                   rendered-interface checks
```

## Development

Requirements:

- Node.js 22 or newer
- pnpm
- Rust stable
- Tauri's Windows prerequisites

Install dependencies:

```powershell
pnpm install
```

Run the desktop application in development mode:

```powershell
pnpm desktop:dev
```

Build the standalone browser bundle:

```powershell
pnpm build:desktop
```

Build Windows installers:

```powershell
pnpm desktop:build
```

The original hosted-site build remains available through:

```powershell
pnpm build
```

## Mathematical conventions

- The ambient field is
  \[
  \mathbb F_{p^r}\cong \mathbb F_p[x]/(C_{p,r}(x)).
  \]
- \(\epsilon=[x]\) denotes the distinguished Conway generator.
- Polynomial coefficients are entered in ascending degree order.
- Multiplication matrices act on column-coordinate vectors.
- For \(d\mid r\), the canonical embedded subfield generator is
  \[
  \omega_d=\epsilon^{(p^r-1)/(p^d-1)}.
  \]

## Live web version

The browser edition remains available at
[finite-field-atlas.bl786.chatgpt.site](https://finite-field-atlas.bl786.chatgpt.site/).

## Status

Version 1.0.0 is the first Windows desktop release. The source is published
without an open-source license until the project owner selects one.
