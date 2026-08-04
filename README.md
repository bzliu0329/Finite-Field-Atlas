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

## Mathematical foundations and attribution

Finite Field Atlas is based on the following two papers. Together they provide
the algorithmic and structural mathematics behind the app's compatible finite
fields, canonical subfield embeddings, Kronecker bases, and multiplication
matrices.

### Conway polynomials

[Lenwood S. Heath and Nicholas A. Loehr, "New algorithms for generating Conway
polynomials over finite fields," *Journal of Symbolic Computation* 38 (2004),
1003-1024](https://doi.org/10.1016/j.jsc.2004.03.002).

A Conway polynomial \(C_{p,n}\) is not merely an arbitrary irreducible
polynomial for constructing \(\mathbb F_{p^n}\). It is the lexicographically
first monic, primitive, irreducible polynomial satisfying compatibility with the
Conway polynomials for every proper subfield degree \(d\mid n\). If \(\epsilon\)
is a root of \(C_{p,n}\), this compatibility makes

\[
\epsilon^{(p^n-1)/(p^d-1)}
\]

the distinguished Conway generator of the embedded copy of
\(\mathbb F_{p^d}\). This is the reason the app can place every subfield in one
ambient field without making unrelated choices of generators.

Heath and Loehr also explain why a direct lexicographic search through all
degree-\(n\) polynomials can be prohibitively expensive and give two faster
constructions. One works with compatible elements in the cyclic multiplicative
group and searches only suitable roots; the other forms a greatest common
divisor of transformed lower-degree Conway polynomials and extracts the
primitive candidate with the smallest minimal polynomial. Both reduce the
search by reusing compatibility with the maximal proper subfields instead of
testing the full space blindly.

The current app bundles commonly used binary Conway polynomials and uses a
recursive, definition-driven search for other small fields. The paper supplies
the mathematical provenance for that definition and the scalable algorithms
for generating larger tables efficiently.

### Matrix representations and subfield structure

[Tzu-Wei Lin, Bo-Jiun Lee, and Hsin-Po Wang, "Matrix Representations of Finite
Fields," arXiv:2606.28675 (2026)](https://arxiv.org/abs/2606.28675).

This paper is the main conceptual background for the app's matrix views. After
choosing an \(\mathbb F_q\)-basis of \(\mathbb F_{q^n}\), multiplication by an
element \(a\) is an \(\mathbb F_q\)-linear map. Writing that map in the chosen
basis gives an injective algebra homomorphism

\[
\rho_q^n:\mathbb F_{q^n}\longrightarrow M_n(\mathbb F_q),
\qquad a\longmapsto [x\mapsto ax].
\]

The paper chooses these bases coherently across towers of finite fields. The
bases factor as Kronecker products, so composing matrix representations along a
tower agrees with the direct representation up to simultaneous row and column
permutations. With this ordering, an element lying in a proper subfield appears
as repeated diagonal blocks. Thus the block size records the smallest visible
subfield containing the element, which is exactly the phenomenon displayed by
the Atlas when a user changes subfield chains and Kronecker bases.

The same viewpoint also turns field trace and norm into matrix trace and
determinant, preserves minimal and characteristic polynomials, and, with normal
bases, represents Frobenius by a cyclic permutation of rows and columns. The app
focuses on the portions most useful for exploring the subfield lattice:
compatible embeddings, path-induced Kronecker bases, multiplication matrices,
and their repeated-block forms.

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
under the MIT License.
