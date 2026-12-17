WebGL PIC/FLIP Fluid
=====================================
by [Austin Eng](http://austineng.github.io)

1. [Overview](#overview)
2. [Debug Views](#debug-views)
3. [Techniques](#techniques)
4. [Performance](#performance)
5. [Build & Running](#build)

## Overview

This project is a WebGL fluid simulation implementing of the PIC/FLIP method described in Zhu & Bridson's Siggraph 2005 paper [Animating Sand as a Fluid](https://www.cs.ubc.ca/~rbridson/docs/zhu-siggraph05-sandfluid.pdf). Bridson's book _Fluid Simulation for Computer Graphics_ was also an invaluable resource while working on this project. For a better understanding of these techniques, it is definitely advised to at least read those two resources.

## [Live Demo](http://austineng.github.io/WebGL-PIC-FLIP-Fluid/demo/)

![](img/fluid.gif)

## Debug Views

![Velocity](img/velocity-debug.png)
Debug view showing grid velocities

![Type](img/type-debug.png)
Debug view showing grid cell types

![Divergence](img/divergence-debug.png)
Debug view showing grid divergences

![Pressure](img/pressure-debug.png)
Debug view showing grid pressures

![Value](img/value-debug.png)
Debug view showing values of the pressure solve. All steps of the conjugate gradient solve are debuggable which was invaluable in checking the math.


## Techniques

As the name implies, PIC/FLIP is a hybrid method which mixes the perspectives of solving the system from a particle point of view (Lagrangian) and solving the system from a grid point of view (Eulerian). One of the motivations behind this is that it is much easier to solve for forces such as pressure on a uniform grid, but it makes more sense to keep track of specific particle attributes such as position and velocity on the particles themselves. Thus, for every frame, we project our particle attributes onto the grid, compute forces and presssure on the grid, and then interpolate updated velocities back onto the particles before advection. The PIC/FLIP part comes in how we update with new velocities. With the PIC approach, we simply update particles with the new grid velocity. With the FLIP approach, we increment the particle velocity by the delta in grid velocity. The latter better maintains individual particle velocities but can become chaotic, so it is common to use a blend of 5% PIC and 95% FLIP.

The following will be an abbreviated breakdown of how all of the steps in the fluid solve are accomplished in shaders.

### Particle-to-Grid

The MAC grid stores velocity components on staggered faces. For each component, the shader locates the particle on that face lattice and transfers velocity to the eight surrounding samples. The weight is the product of three linear factors, each equal to `max(1 - abs(distance), 0)` in cell widths. Both transfer directions clamp to the same face bounds and use the same trilinear weights.

The scatter textures store XY slices side by side in tiles. Each of three draws handles one velocity component. A 2×2 point covers four XY neighbors and writes two pairs of (weighted velocity, weight) for the adjacent Z slices into RG and BA. The normalization pass combines each slice's RG sums with the previous slice's BA sums before dividing. This covers the same 24 samples with three vertices per particle. On devices without `EXT_float_blend`, only these local sums use half precision. Particle state, grid velocities and the pressure solver stay in 32-bit floating point.

### Mark-Cells

The type texture starts as air. One point per particle marks its containing cell as fluid, with particles on an upper wall assigned to the last physical cell. Only occupied cells participate in the pressure solve. Empty neighbors remain air even when they receive velocity contributions.

### Copy-Grid

The solver saves the grid velocity before applying forces, wall conditions and pressure. With **Midpoint flow** enabled, it first extends velocities two layers into the air so the saved field and the projected field use the same stencil at the original particle positions.

### Gravity-Update

This is a fairly simple step where we just render a fullscreen quad and increment the y-velocities by G * timestep. In practice, I only update velocities near non-air cells or the debug views become difficult to view.

### Pressure-solve

This is the most computational intensive part of the fluid solve. This is fairly complicated (it is definitely advised to read Bridson's book), but in short, we want to solve a pressure equation that will result in 0 divergence within the fluid. In other words, we want to compute pressures that will cause the fluid to move in such a way that it does not lose or gain any volume. 

This comes down to solving a system `Ap = b`, where `b` is a vector of divergences (total change in velocity across a cell), and `A` is a coefficient matrix. If we have an `X x Y x Z` grid, the dimensions of `A` are `X*Y*Z x X*Y*Z`. If you work through the pressure equations, we realize that the diagonal entries of A denote the number of non-solid neighbors that cell `(i, j, k)` has, and the entries of the form `<(i1, j1, k1), (i2, j2, k2)>` are `-1` if those two cells are both fluid and `0` otherwise. Fortunately, this means that `A` is a very, very sparse matrix because each cell has at most 6 neighbors. Every row and column in `A` has __at most__ 7 entries. Furthermore, A is symmetric so half of the non-diagonal entries don't need to be stored. This ultimately comes down to just 4 entries per cell, which is easily stored in the RGBA components of a single texture!

The system is solved using the [preconditioned conjugate gradient method](https://en.wikipedia.org/wiki/Conjugate_gradient_method#The_preconditioned_conjugate_gradient_method) which is an iterative method for solving systems like this (symmetric, positive-definite). The details are better explained elsewhere but I will briefly explain how some of the important steps are accomplished.

__Preconditioning__

The default solver uses the Incomplete Poisson preconditioner (IPP). Let `L` be the strictly lower triangular part of the pressure matrix and `D` its diagonal. With `H = I - L D⁻¹`, the approximate inverse is `H Hᵀ`. The same shader that updates the pressure and residual computes `z = H Hᵀ r`. It evaluates the following two expressions together, reconstructing neighboring values of `q` from the residual stencil.

1. Compute `q = r - D⁻¹ Lᵀ r` using the three positive neighbors and the current cell's diagonal.
2. Compute `z = q - L D⁻¹ q` using the three negative neighbors and their diagonals.

Disabling IPP while keeping preconditioning enabled selects red-black IC(0). Every face neighbor has the opposite color, so red pivots are independent and black pivots depend only on red ones. The solver builds the inverse pivots once per time step, then applies the two triangular factors in two passes per iteration.

PCG starts with `s = z`. Subsequent iterations preserve the previous direction until the update `s = z + βs`. The matrix-vector pass computes this update at each stencil sample while forming `As`. With preconditioning disabled, plain CG uses the residual in place of `z`.

__Dot Products__

The solver computes `rᵀz` once before the loop. Each iteration computes `sᵀAs` and the next `rᵀz`. Fragments sum independent tiles in 32-bit floating point. Small and medium grids use a single reduction pass per dot product. Large grids use smaller tiles and repeat the reduction to keep the work parallel. Each vertex of the next fullscreen draw sums the remaining values and computes the same scalar ratio (`α` or `β`).

With `OES_texture_float_linear`, the final sum on small and medium grids samples the centers of 2×2 blocks of partial sums. Each lookup averages four entries. The factor of ¼ cancels between numerator and denominator. Padding an odd edge with zeros gives every valid entry equal weight. Other devices read each partial sum separately. Both paths leave the simulation fields on nearest-neighbor sampling.

__Pressure convergence__

On WebGL2, **Fluid → Early exit** makes **Max iterations** an upper bound. The solver periodically compares the current residual with the initial right-hand side. It stops when `‖r‖₂ ≤ 10⁻⁶ ‖b‖₂` or reaches the cap. This test uses the residual updated by CG. Recomputing `b − Ap` from the stored pressure can show a larger error due to rounding.

The first check depends on the longest grid dimension. Subsequent checks are 16 iterations apart, skipping the final eight iterations where a GPU synchronization would save little work. Each check adds the squared norms to two unused channels of the existing dot product and reads back only the final tile sums. Disable **Early exit** to run the full iteration count without those readbacks. WebGL1 always uses the fixed count.

### Velocity Extrapolation

The pressure projection fixes normal velocities at stationary walls and updates faces touching fluid, including fluid-air interfaces. **Midpoint flow** is enabled by default. It averages valid neighbors in all six directions, extending the projected field four layers to support sampling along a trajectory. Disabling it fills one layer of air-air faces using the four transverse neighbors of each face. Each component tracks its own validity in the grid texture's alpha channel. Both paths preserve the projected fluxes of fluid cells.

### Grid-To-Particle

The shader blends the projected grid velocity (PIC) with the previous particle velocity plus the change in grid velocity (FLIP). Both samples for FLIP use the original particle position. With **Midpoint flow** disabled, an Euler step advances the position with this blended velocity.

The default midpoint step estimates the halfway position using the projected grid velocity, then samples the projected field there to advance the particle for the full step. It keeps the same PIC/FLIP velocity update. The grid is held fixed during this midpoint calculation. Neither mode guarantees monotonic particle energy. To compare modes, toggle **Fluid → Midpoint flow** and use **Controls → restart** for a fresh run.

### Particle contact with walls

The wall face has zero normal grid velocity. A point placed exactly on that face can keep sampling zero even when nearby fluid moves away. For box-seeded particles, the shader limits the marker center to half the initial particle spacing from each wall. The spacing comes from the region's particle density. This is a geometric approximation to the volume represented by a marker. It applies equally on all six faces and adds no velocity or bounce. The pressure grid retains its full size.

## Performance

On page load the demo tests the opening frames at several grid and particle densities, starting at 100,000. It searches up or down between 5,000 and 1,000,000 for the highest setting that averages at least **30 FPS**. If even the lowest setting is too slow, the demo uses that setting. Each trial warms up once and times up to eight simulation and rendering frames. A one-pixel readback at each end of the sample includes GPU work in the timing.

The simulation starts fresh at the selected density and keeps it fixed. Later splashes can run below 30 FPS. To override the result, change **Fluid → density** and click **Controls → restart**. Reload the page to calibrate again.

At a density of 100,000, each IPP iteration takes four draws. Two evaluate the search direction and pressure updates and two reduce the dot products. The two particle textures each use the smallest even square that fits all position/velocity pairs.

The following measurements are historical and predate the solver corrections.

**Tested on: Windows 10, i7-4770K @ 3.50GHz 16GB, GTX 780 3072MB**

| Grid Density   | FPS (Incomplete Cholesky) | FPS (Incomplete Poisson) |
|----------------|---------------------------|--------------------------|
| 5,000          | 40                        | 60                       |
| 10,000         | 30                        | 60                       |
| 50,000         | 9                         | 33                       |
| 100,000        | 3                         | 17                       |
| 500,000        | 0.5                       | 6                        |
| 1,000,000      | 0.2                       | 3                        |

## Build

1. [Install `Node.js`](https://nodejs.org/en/download/)
2. Fork and clone this repository.
3. `npm install` in the project root directory.
4. `npm run build` and open `demo/index.html` OR `npm start` and navigate to `localhost:3000/demo`

## Regression tests

Run `node test/calibration.js` to check the startup search and timing without a GPU.

Run `npm run test:server` and open [the test page](http://127.0.0.1:8738/test/) in a browser with WebGL2 and floating-point render targets. The tests run the production shaders on a small non-cubic grid. They always exercise the fallback and also run the 32-bit blending path when supported. They check trilinear scatter, occupied cells, particle interpolation, wall flux, pressure residual and final fluid divergence in all three solver modes. They also check both advection paths, the preservation of uniform motion at four alignments, and whether an isolated droplet can leave the ceiling under gravity. Larger grids check odd tile counts, multilevel reduction and the pressure stencil at all eight corners against an independent CPU solve. A connected fluid volume tests the convergence threshold, the iteration cap and fixed-count mode.
