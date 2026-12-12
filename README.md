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

The elements of $\mathbb F_p$ are easy to write down. Use $0,1,\ldots,p-1$
and do arithmetic modulo $p$. For $\mathbb F_{p^r}$ with $r>1$, we need a
different way to write the elements and a rule for multiplying them.

### Conway polynomials

Start by picking an irreducible polynomial $f(x)$ of degree $r$ over
$\mathbb F_p$. The field elements are the polynomial remainders of degree
less than $r$. To multiply two elements, multiply the polynomials and take
the remainder modulo $f(x)$.

For example, take $f(x)=x^2+x+1$ over $\mathbb F_2$. The four elements
are $0$, $1$, $x$, and $x+1$. The defining relation gives $x^2=x+1$,
so $1,x,x^2$ are all the nonzero elements. In fact,
$x^3=x(x+1)=x^2+x=1$. Thus $x$ generates the multiplicative group of
$\mathbb F_4$.

Now take an irreducible polynomial of degree 4 over $\mathbb F_2$ to
construct $\mathbb F_{16}$. Can we again list all the nonzero elements
as powers of $x$? The answer depends on the polynomial. For example,
$x^4+x^3+x^2+x+1$ is irreducible, but multiplying its defining relation
by $x-1$ gives $x^5-1=0$. Since $x\ne 1$, its powers cycle after just
five steps. To get all 15 nonzero elements as powers of $x$, choose a
**primitive** polynomial, meaning one whose root generates the entire
multiplicative group.

#### Embedding the four-element field in the sixteen-element field

Start with **any** primitive quartic over $\mathbb F_2$ and let
$\alpha$ be its root in $\mathbb F_{16}$. By primitivity, $\alpha$ has
order 15, so every nonzero element is $\alpha^k$ for some $0\le k<15$.

Every nonzero element of the subfield $\mathbb F_4$ has cube 1 because
its multiplicative group has order 3. Which powers of $\alpha$ have
cube 1? We have $(\alpha^k)^3=\alpha^{3k}$, so the cube is 1 exactly
when 15 divides $3k$, or equivalently when 5 divides $k$. The only
possibilities are $1,\alpha^5,\alpha^{10}$. Since $\mathbb F_4$ has
three nonzero elements, these are exactly $\mathbb F_4^\times$.
Thus the fifth powers give the same subgroup for every primitive
quartic.

Now put $\beta=\alpha^5$. Since $\beta^3=1$ and $\beta\ne 1$,
factoring gives $(\beta-1)(\beta^2+\beta+1)=0$, so
$\beta^2+\beta+1=0$. This is the relation satisfied by $x$ in our
model of $\mathbb F_4$, so we can embed that model by sending $x$
to $\beta$.

We choose $C_{2,2}(x)=x^2+x+1$ first. For a root $\alpha$ of a
primitive quartic, we want $\beta=\alpha^5$ to do two things.

1. Have order 3, so it generates $\mathbb F_4^\times$.
2. Satisfy $C_{2,2}(\beta)=0$, so we can send $x$ to $\beta$ in the
   polynomial model of $\mathbb F_4$.

Primitivity guarantees the first condition. In this example, the first
condition implies the second, since both elements of order 3 satisfy
$x^2+x+1=0$. Thus both primitive quartics, $x^4+x+1$ and $x^4+x^3+1$,
pass the compatibility test. In general, satisfying the prescribed
polynomial is an extra requirement.

Compatibility therefore leaves two choices in this example. The
Conway convention takes the first qualifying polynomial in its fixed
ordering, which gives $C_{2,4}(x)=x^4+x+1$.

#### The general rule

Write $C_{p,r}$ for the Conway polynomial of degree $r$ over $\mathbb F_p$.
It is chosen after the Conway polynomials $C_{p,d}$ for the proper divisors
$d$ of $r$. A root $\alpha$ of $C_{p,r}$ must generate the nonzero elements
of $\mathbb F_{p^r}$ under multiplication. Such a root is called
**primitive**. The compatibility rule is that for each proper divisor $d$
of $r$,

$$
\beta=\alpha^{(p^r-1)/(p^d-1)}
\qquad\text{must satisfy}\qquad C_{p,d}(\beta)=0.
$$

There are $p^r-1$ nonzero elements in the larger field and $p^d-1$ in
the subfield. The exponent is their ratio. If we let $m$ be that ratio,
then $\beta^k=1$ exactly when $p^r-1$ divides $mk$, or equivalently when
$p^d-1$ divides $k$. So $\beta$ has order $p^d-1$ and generates the
unique subgroup of that size. This subgroup is precisely the set of
nonzero elements of the subfield $\mathbb F_{p^d}$.

The order tells us that $\beta$ generates the subfield. The equation
$C_{p,d}(\beta)=0$ also tells us that we can plug $\beta$ in for $x$ in
the polynomial model of the smaller field. For example, the element
$1+x$ in that model becomes $1+\beta$ in the larger field. This is what
lets the Atlas carry out addition and multiplication the same way before
and after embedding.

These choices also agree along a chain of subfields. If $e$ divides $d$
and $d$ divides $r$, the two exponent ratios multiply to the direct
ratio $(p^r-1)/(p^e-1)$. When several monic primitive irreducible
polynomials satisfy the rule, the Conway convention picks the first
one in a fixed ordering.

> **The recursive construction.** Fix a prime $p$ and start with a
> prescribed monic linear polynomial whose root generates
> $\mathbb F_p^\times$. Then work through degrees $r=2,3,4,\ldots$.
> At degree $r$, choose the first monic primitive polynomial in the
> Conway ordering whose root $\alpha$ satisfies this rule for every
> proper divisor $d$ of $r$: the prescribed power
> $\alpha^{(p^r-1)/(p^d-1)}$ is a root of the polynomial already chosen
> in degree $d$. Such a choice exists at every step, so the process
> continues to every extension degree. Starting with the Conway linear
> polynomial gives the usual sequence $C_{p,1},C_{p,2},C_{p,3},\ldots$.

#### Two more examples

**From $\mathbb F_3$ to $\mathbb F_9$.** The chosen linear polynomial is
$C_{3,1}(x)=x+1$, whose root is $2=-1$ in $\mathbb F_3$. Let $\alpha$
be a root of $C_{3,2}(x)=x^2+2x+2$. It has order 8, so the prescribed
power is $\beta=\alpha^{(9-1)/(3-1)}=\alpha^4$, which has order 2.
The only element of order 2 in $\mathbb F_3^\times$ is $-1$, so
$\beta+1=0$ follows automatically.

**From $\mathbb F_5$ to $\mathbb F_{25}$.** Here the chosen linear
polynomial is $C_{5,1}(x)=x+3$, whose root is $2$ in $\mathbb F_5$.
Let $\alpha$ be a root of $C_{5,2}(x)=x^2+4x+2$. It has order 24,
so the prescribed power is $\beta=\alpha^{(25-1)/(5-1)}=\alpha^6$,
which has order 4. The other root of the quadratic is $\alpha^5$,
so the product of its roots gives $\alpha^6=2$. Thus $\beta+3=0$.

**A primitive quadratic that fails the test.** Set
$\gamma=\alpha^{-1}$. Dividing $\alpha^2+4\alpha+2=0$ by $\alpha^2$
gives $1+4\gamma+2\gamma^2=0$. Multiplying by $3=2^{-1}$ in
$\mathbb F_5$ gives $\gamma^2+2\gamma+3=0$. Thus
$f(x)=x^2+2x+3$ is a primitive quadratic, because its root $\gamma$
has the same order 24 as $\alpha$.

But $\gamma^6=(\alpha^6)^{-1}=2^{-1}=3$ in $\mathbb F_5$. This has
order 4, yet $C_{5,1}(\gamma^6)=3+3=1$ in $\mathbb F_5$. So
$x^2+2x+3$ is incompatible with the prescribed polynomial $x+3$.

#### Conway polynomials for small primes

| Prime $p$ | $C_{p,1}(x)$ | $C_{p,2}(x)$ | $C_{p,3}(x)$ | $C_{p,4}(x)$ |
| --- | --- | --- | --- | --- |
| $2$ | $x+1$ | $x^2+x+1$ | $x^3+x+1$ | $x^4+x+1$ |
| $3$ | $x+1$ | $x^2+2x+2$ | $x^3+2x+1$ | $x^4+2x^3+2$ |
| $5$ | $x+3$ | $x^2+4x+2$ | $x^3+3x+3$ | $x^4+4x^2+4x+2$ |

For instance, in the $p=3$ row, a root $\alpha$ of $C_{3,4}$ gives
a root $\alpha^{10}$ of $C_{3,2}$ because $(3^4-1)/(3^2-1)=10$.
The degree-3 polynomial is also in the table, but $3$ does not divide
$4$, so the corresponding field is not a subfield of $\mathbb F_{3^4}$.

The entries come from Frank Lübeck's tables for
[$p=2$](https://www.math.rwth-aachen.de/~Frank.Luebeck/data/ConwayPol/CP2.html),
[$p=3$](https://www.math.rwth-aachen.de/~Frank.Luebeck/data/ConwayPol/CP3.html),
and [$p=5$](https://www.math.rwth-aachen.de/~Frank.Luebeck/data/ConwayPol/CP5.html).

The Atlas bundles Conway polynomials for commonly used binary fields and
searches for them directly in other small fields. For the definition and
faster ways to compute these polynomials, see
[Lenwood S. Heath and Nicholas A. Loehr, "New algorithms for generating Conway
polynomials over finite fields," *Journal of Symbolic Computation* 38 (2004),
1003–1024](https://doi.org/10.1016/j.jsc.2004.03.002).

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
