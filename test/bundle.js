/******/ (function(modules) { // webpackBootstrap
/******/ 	// The module cache
/******/ 	var installedModules = {};
/******/
/******/ 	// The require function
/******/ 	function __webpack_require__(moduleId) {
/******/
/******/ 		// Check if module is in cache
/******/ 		if(installedModules[moduleId])
/******/ 			return installedModules[moduleId].exports;
/******/
/******/ 		// Create a new module (and put it into the cache)
/******/ 		var module = installedModules[moduleId] = {
/******/ 			exports: {},
/******/ 			id: moduleId,
/******/ 			loaded: false
/******/ 		};
/******/
/******/ 		// Execute the module function
/******/ 		modules[moduleId].call(module.exports, module, module.exports, __webpack_require__);
/******/
/******/ 		// Flag the module as loaded
/******/ 		module.loaded = true;
/******/
/******/ 		// Return the exports of the module
/******/ 		return module.exports;
/******/ 	}
/******/
/******/
/******/ 	// expose the modules object (__webpack_modules__)
/******/ 	__webpack_require__.m = modules;
/******/
/******/ 	// expose the module cache
/******/ 	__webpack_require__.c = installedModules;
/******/
/******/ 	// __webpack_public_path__
/******/ 	__webpack_require__.p = "";
/******/
/******/ 	// Load entry module and return exports
/******/ 	return __webpack_require__(0);
/******/ })
/************************************************************************/
/******/ ([
/* 0 */
/***/ (function(module, exports, __webpack_require__) {

	'use strict';
	
	var _slicedToArray = function () { function sliceIterator(arr, i) { var _arr = []; var _n = true; var _d = false; var _e = undefined; try { for (var _i = arr[Symbol.iterator](), _s; !(_n = (_s = _i.next()).done); _n = true) { _arr.push(_s.value); if (i && _arr.length === i) break; } } catch (err) { _d = true; _e = err; } finally { try { if (!_n && _i["return"]) _i["return"](); } finally { if (_d) throw _e; } } return _arr; } return function (arr, i) { if (Array.isArray(arr)) { return arr; } else if (Symbol.iterator in Object(arr)) { return sliceIterator(arr, i); } else { throw new TypeError("Invalid attempt to destructure non-iterable instance"); } }; }();
	
	var _bound = __webpack_require__(1);
	
	var _bound2 = _interopRequireDefault(_bound);
	
	var _grid = __webpack_require__(3);
	
	var _grid2 = _interopRequireDefault(_grid);
	
	var _particles = __webpack_require__(5);
	
	var _sim = __webpack_require__(6);
	
	var _sim2 = _interopRequireDefault(_sim);
	
	function _interopRequireDefault(obj) { return obj && obj.__esModule ? obj : { default: obj }; }
	
	function _toConsumableArray(arr) { if (Array.isArray(arr)) { for (var i = 0, arr2 = Array(arr.length); i < arr.length; i++) { arr2[i] = arr[i]; } return arr2; } else { return Array.from(arr); } }
	
	var results = document.getElementById('results');
	var gl = document.createElement('canvas').getContext('webgl2');
	var log = function log(text) {
	  results.textContent += '\n' + text;
	};
	
	function check(ok, message) {
	  if (!ok) throw new Error(message);
	}
	
	function near(actual, expected, message) {
	  var tolerance = arguments.length > 3 && arguments[3] !== undefined ? arguments[3] : 1e-5;
	
	  check(Math.abs(actual - expected) < tolerance, message + ': got ' + actual + ', expected ' + expected);
	}
	
	function read(target, size) {
	  var values = new Float32Array(4 * size * size);
	  gl.bindFramebuffer(gl.FRAMEBUFFER, target.fbo);
	  gl.readPixels(0, 0, size, size, gl.RGBA, gl.FLOAT, values);
	  gl.bindFramebuffer(gl.FRAMEBUFFER, null);
	  check(gl.getError() === gl.NO_ERROR, 'WebGL error during simulation or readback');
	  return values;
	}
	
	// Independently interpolate on the staggered face lattice, skipping texture padding.
	function sample(grid, field, pos, axis) {
	  var _grid$count = _slicedToArray(grid.count, 2),
	      nx = _grid$count[0],
	      ny = _grid$count[1];
	
	  var coord = pos.map(function (x, i) {
	    var centered = i !== axis;
	    var u = (x - grid.min[i]) / grid.cellSize - (centered ? 0.5 : 0);
	    return Math.max(0, Math.min(u, grid.count[i] - (centered ? 2 : 1)));
	  });
	  var result = 0;
	
	  var _loop = function _loop(mask) {
	    var weight = 1;
	
	    var _coord$map = coord.map(function (u, i) {
	      var high = mask & 1 << i;
	      var fraction = u - Math.floor(u);
	      weight *= high ? fraction : 1 - fraction;
	      return high ? Math.ceil(u) : Math.floor(u);
	    }),
	        _coord$map2 = _slicedToArray(_coord$map, 3),
	        x = _coord$map2[0],
	        y = _coord$map2[1],
	        z = _coord$map2[2];
	
	    result += weight * field[4 * (x + nx * (y + ny * z)) + axis];
	  };
	
	  for (var mask = 0; mask < 8; ++mask) {
	    _loop(mask);
	  }
	  return result;
	}
	
	// Direct evaluation of the tent kernel at a face, independent of the GPU's
	// choice of which eight points to rasterize for each particle.
	function deposited(grid, points, face, axis) {
	  var weight = 0;
	  var sum = 0;
	  points.forEach(function (p) {
	    var w = 1;
	    face.forEach(function (x, i) {
	      var shift = i === axis ? 0 : 0.5;
	      var u = (p[i] - grid.min[i]) / grid.cellSize - shift;
	      var clamped = Math.max(0, Math.min(u, grid.count[i] - 1 - 2 * shift));
	      w *= Math.max(0, 1 - Math.abs(clamped - x));
	    });
	    weight += w;
	    sum += w * p[3 + axis];
	  });
	  return weight ? sum / weight : 0;
	}
	
	// A converged solution alone cannot tell whether the search direction was
	// preserved. Compare two iterations against an independent double-precision
	// solve on the fluid rows, using unit cell width and the actual initial RHS.
	function checkIterations(grid, types, rhs, pressure, ipp) {
	  var _grid$count2 = _slicedToArray(grid.count, 2),
	      nx = _grid$count2[0],
	      ny = _grid$count2[1];
	
	  var rows = [];
	  var offsets = new Map();
	  for (var k = 0; k < types.length; k += 4) {
	    if (types[k] !== 1) continue;
	    offsets.set(k, rows.length);
	    rows.push(k);
	  }
	  var diagonal = rows.map(function (k) {
	    var idx = k / 4;
	    var xyz = [idx % nx, Math.floor(idx / nx) % ny, Math.floor(idx / (nx * ny))];
	    return xyz.reduce(function (d, x, i) {
	      return d + Number(x > 0) + Number(x < grid.count[i] - 2);
	    }, 0);
	  });
	  var edges = [];
	  rows.forEach(function (k, i) {
	    var _arr = [4, 4 * nx, 4 * nx * ny];
	
	    for (var _i = 0; _i < _arr.length; _i++) {
	      var h = _arr[_i];
	      if (offsets.has(k + h)) edges.push([i, offsets.get(k + h)]);
	    }
	  });
	  function apply(r) {
	    if (!ipp) return r.slice();
	    var q = r.slice();
	    edges.forEach(function (_ref) {
	      var _ref2 = _slicedToArray(_ref, 2),
	          i = _ref2[0],
	          j = _ref2[1];
	
	      q[i] += r[j] / diagonal[i];
	    });
	    var z = q.slice();
	    edges.forEach(function (_ref3) {
	      var _ref4 = _slicedToArray(_ref3, 2),
	          i = _ref4[0],
	          j = _ref4[1];
	
	      z[j] += q[i] / diagonal[i];
	    });
	    return z;
	  }
	  var dot = function dot(a, b) {
	    return a.reduce(function (sum, x, i) {
	      return sum + x * b[i];
	    }, 0);
	  };
	  var r = rows.map(function (k) {
	    return rhs[k + 1];
	  });
	  var s = apply(r);
	  var sigma = dot(s, r);
	  var p = rows.map(function () {
	    return 0;
	  });
	
	  var _loop2 = function _loop2(step) {
	    var As = s.map(function (v, i) {
	      return v * diagonal[i];
	    });
	    edges.forEach(function (_ref5) {
	      var _ref6 = _slicedToArray(_ref5, 2),
	          i = _ref6[0],
	          j = _ref6[1];
	
	      As[i] -= s[j];As[j] -= s[i];
	    });
	    var alpha = sigma / dot(s, As);
	    s.forEach(function (v, i) {
	      p[i] += alpha * v;
	    });
	    r = r.map(function (v, i) {
	      return v - alpha * As[i];
	    });
	    var z = apply(r);
	    var next = dot(z, r);
	    s = s.map(function (v, i) {
	      return z[i] + next / sigma * v;
	    });
	    sigma = next;
	  };
	
	  for (var step = 0; step < 2; ++step) {
	    _loop2(step);
	  }
	  rows.forEach(function (k, i) {
	    return near(pressure[k], p[i], 'Two-step pressure at row ' + i);
	  });
	}
	
	function run(allowFloatBlend) {
	  log(allowFloatBlend ? 'Float blending' : 'Half-float scatter and 32-bit pressure reduction');
	
	  var _MAC = (0, _grid2.default)(gl),
	      MACGrid = _MAC.MACGrid;
	
	  var Particles = (0, _particles._ParticleBuffer)(gl);
	
	  var _Simulation = (0, _sim2.default)(gl, { allowFloatBlend: allowFloatBlend }),
	      Sim = _Simulation.Sim;
	
	  var grid = new MACGrid(new _bound2.default({
	    minX: 0, minY: 0, minZ: 0, maxX: 7.8, maxY: 8.2, maxZ: 9.4
	  }), 1);
	
	  var _grid$count3 = _slicedToArray(grid.count, 3),
	      nx = _grid$count3[0],
	      ny = _grid$count3[1],
	      nz = _grid$count3[2];
	
	  var index = function index(x, y, z) {
	    return 4 * (x + nx * (y + ny * z));
	  };
	  var strides = [4, 4 * nx, 4 * nx * ny];
	  check(nx === 9 && ny === 10 && nz === 11, 'Non-integral grid dimensions');
	  grid.max.forEach(function (x, i) {
	    return near(x, grid.min[i] + (grid.count[i] - 1) * grid.cellSize, 'Upper wall');
	  });
	
	  // The first particle is isolated. The others test edges, corners and an
	  // irregular connected patch of fluid touching the low X wall.
	  var points = [[3.9, 3.5, 3.5, 1, 0, 0], [7.75, 6.25, 3.5, 0.5, 1, -1], [6.2, 8.9, 5, 1, -1, 0.1], [5.2, 6, 9.8, 0.1, 0.2, 1], [8, 9, 10, 1, 2, 3], [0.2, 2.3, 6.5, 1, 0, 1], [0.3, 3.3, 7.1, 1, 1, 0], [0.5, 3.2, 6.1, 1, -1, 1], [0.1, 4.1, 6.4, -2, 0, 1], [1.4, 3, 6.7, 2, 1, -2]];
	  var occupied = new Set(points.map(function (p) {
	    var cell = p.slice(0, 3).map(function (x, i) {
	      return Math.min(Math.floor(x), grid.count[i] - 2);
	    });
	    return index.apply(undefined, _toConsumableArray(cell));
	  }));
	  var particles = new Particles();
	  particles.addRegion({ particleIterator: function particleIterator(emit) {
	      return points.forEach(function (p) {
	        return emit(p[0], p[1], p[2]);
	      });
	    } });
	  particles.create();
	  points.forEach(function (p, i) {
	    return particles.buffer.set(p.slice(3), 8 * i + 4);
	  });
	  var size = particles.textureLength;
	  var twoSteps = Sim(grid, particles, 2);
	  var sim = Sim(grid, particles, 40);
	  var modes = [{ name: 'IPP', precondition: true, ipp: true }, { name: 'CG', precondition: false, ipp: false }, { name: 'Red-black IC(0)', precondition: true, ipp: false }];
	
	  function resetParticles() {
	    gl.bindTexture(gl.TEXTURE_2D, particles.A.tex);
	    gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, size, size, gl.RGBA, gl.FLOAT, particles.buffer);
	  }
	  var _iteratorNormalCompletion = true;
	  var _didIteratorError = false;
	  var _iteratorError = undefined;
	
	  try {
	    var _loop3 = function _loop3() {
	      var mode = _step.value;
	
	      if (mode.ipp || !mode.precondition) {
	        resetParticles();
	        twoSteps.step(0, Object.assign({ smooth: 100, midpoint: false }, mode));
	        checkIterations(grid, read(grid.T, grid.textureLength), read(grid.div, grid.textureLength), read(grid.PCG1, grid.textureLength), mode.ipp);
	      }
	      resetParticles();
	      // A zero timestep isolates the transfers and projection from gravity/advection.
	      sim.step(0, Object.assign({ smooth: 100, midpoint: false }, mode));
	      var types = read(grid.T, grid.textureLength);
	      var field = read(grid.A, grid.textureLength);
	      var old = read(grid.old, grid.textureLength);
	      var rhs = read(grid.div, grid.textureLength);
	      var pressure = read(grid.PCG1, grid.textureLength);
	      var pic = read(particles.A, size);
	      points.forEach(function (pos, i) {
	        for (var axis = 0; axis < 3; ++axis) {
	          near(pic[8 * i + 4 + axis], sample(grid, field, pos.slice(0, 3), axis), 'PIC interpolation');
	        }
	      });
	
	      var maxDiv = 0;
	      var maxResidual = 0;
	      var maxRhs = 0;
	      for (var _z = 0; _z < nz; ++_z) {
	        for (var y = 0; y < ny; ++y) {
	          var _loop4 = function _loop4(x) {
	            var k = index(x, y, _z);
	            var cell = [x, y, _z];
	            near(types[k], Number(occupied.has(k)), 'Cell occupancy ' + cell);
	            for (var a = 0; a < 3; ++a) {
	              if (cell[a] === 0 || cell[a] === grid.count[a] - 1) near(field[k + a], 0, 'Wall flux');
	              // Only the fallback's local scatter sums are rounded to half precision.
	              var expected = deposited(grid, points, cell, a);
	              var tolerance = allowFloatBlend ? 1e-5 : 0.003 * Math.max(1, Math.abs(expected));
	              near(old[k + a], expected, 'Scatter at ' + cell + ' axis ' + a, tolerance);
	            }
	            if (types[k] !== 1) {
	              near(pressure[k], 0, 'Pressure outside fluid');
	              return 'continue';
	            }
	            var div = 0;
	            var Ap = 0;
	            strides.forEach(function (h, a) {
	              div += field[k + h + a] - field[k + a];
	              if (cell[a] > 0) Ap += pressure[k] - pressure[k - h];
	              if (cell[a] < grid.count[a] - 2) Ap += pressure[k] - pressure[k + h];
	            });
	            maxRhs = Math.max(maxRhs, Math.abs(rhs[k + 1]));
	            maxDiv = Math.max(maxDiv, Math.abs(div));
	            maxResidual = Math.max(maxResidual, Math.abs(Ap - rhs[k + 1]));
	          };
	
	          for (var x = 0; x < nx; ++x) {
	            var _ret4 = _loop4(x);
	
	            if (_ret4 === 'continue') continue;
	          }
	        }
	      }check(maxRhs > 0.1, 'Pressure test needs nonzero divergence');
	      near(maxResidual, 0, mode.name + ' pressure residual');
	      near(maxDiv, 0, mode.name + ' final divergence');
	      log(mode.name + ' passed. Max residual ' + maxResidual.toExponential(2) + ', max divergence ' + maxDiv.toExponential(2));
	    };
	
	    for (var _iterator = modes[Symbol.iterator](), _step; !(_iteratorNormalCompletion = (_step = _iterator.next()).done); _iteratorNormalCompletion = true) {
	      _loop3();
	    }
	    // Check both ways of moving particles against CPU samples of the projected
	    // field. FLIP must always sample the change at the original position.
	  } catch (err) {
	    _didIteratorError = true;
	    _iteratorError = err;
	  } finally {
	    try {
	      if (!_iteratorNormalCompletion && _iterator.return) {
	        _iterator.return();
	      }
	    } finally {
	      if (_didIteratorError) {
	        throw _iteratorError;
	      }
	    }
	  }
	
	  var initial = particles.buffer.slice();
	  var dt = 1 / 60;
	  var axes = [0, 1, 2];
	  var _arr2 = [false, true];
	
	  var _loop5 = function _loop5() {
	    var midpoint = _arr2[_i2];
	    resetParticles();
	    var settings = { smooth: 5, precondition: true, ipp: true };
	    if (!midpoint) settings.midpoint = false; // Omitting the option must enable RK2.
	    sim.step(dt, settings);
	    var field = read(grid.A, grid.textureLength);
	    var old = read(grid.old, grid.textureLength);
	    var next = read(particles.A, size);
	    // The isolated particle's unit X speed should reach a diagonal face two
	    // hops away in both midpoint snapshots, and four hops away only after projection.
	    near(old[index(3, 2, 2)], Number(midpoint), 'Saved surface velocity');
	    near(old[index(3, 1, 1)], 0, 'Saved extrapolation limit');
	    near(field[index(3, 1, 1)], Number(midpoint), 'Midpoint sampling band');
	    var clamp = function clamp(x, i) {
	      return Math.max(grid.min[i], Math.min(x, grid.max[i]));
	    };
	    points.forEach(function (p, i) {
	      var pos = p.slice(0, 3);
	      var current = axes.map(function (a) {
	        return sample(grid, field, pos, a);
	      });
	      var mid = axes.map(function (a) {
	        return clamp(pos[a] + 0.5 * dt * current[a], a);
	      });
	      axes.forEach(function (a) {
	        var flip = p[3 + a] + current[a] - sample(grid, old, pos, a);
	        var velocity = 0.95 * flip + 0.05 * current[a];
	        var motion = midpoint ? sample(grid, field, mid, a) : velocity;
	        near(next[8 * i + 4 + a], velocity, 'Blended FLIP velocity');
	        near(next[8 * i + a], clamp(pos[a] + dt * motion, a), 'Advection');
	      });
	    });
	    // With no timestep, a uniformly moving block must keep its speed even
	    // when its surface lies close to a cell boundary.
	    var _arr4 = [0.12, 0.49, 0.58, 0.79];
	
	    var _loop6 = function _loop6() {
	      var offset = _arr4[_i4];
	      for (var _i5 = 0; _i5 < particles.length; _i5++) {
	        particles.buffer.set([2.12 + (_i5 & 1), 2 + offset + (_i5 >> 1 & 1), 2.12 + (_i5 >> 2), 0, 0, 1, 0, 0], 8 * _i5);
	      }
	      resetParticles();
	      sim.step(0, { smooth: 5, precondition: true, ipp: true, midpoint: midpoint });
	      var state = read(particles.A, size);
	
	      var _loop7 = function _loop7(_i6) {
	        axes.forEach(function (a) {
	          return near(state[8 * _i6 + 4 + a], Number(a === 1), 'Uniform translation');
	        });
	      };
	
	      for (var _i6 = 0; _i6 < particles.length; _i6++) {
	        _loop7(_i6);
	      }
	    };
	
	    for (var _i4 = 0; _i4 < _arr4.length; _i4++) {
	      _loop6();
	    }
	    particles.buffer.set(initial);
	    log((midpoint ? 'Midpoint (default)' : 'Euler') + ' advection and uniform translation passed.');
	  };
	
	  for (var _i2 = 0; _i2 < _arr2.length; _i2++) {
	    _loop5();
	  }
	
	  // At density 8 the marker spacing is 1/2. Aim a marker at the lid
	  // and check that it stays in contact while the projected flow is up,
	  // then leaves under gravity with no added downward velocity.
	  var drop = new Particles();
	  var contact = grid.max[1] - 0.25;
	  drop.addRegion(new _particles.BoxRegion(8, new _bound2.default({
	    minX: 3.5, minY: contact, minZ: 3.5, maxX: 3.6, maxY: contact + 0.1, maxZ: 3.6
	  })));
	  drop.create();
	  check(drop.length === 1, 'Single ceiling marker');
	  var fall = Sim(grid, drop, 4);
	  var _arr3 = [false, true];
	  for (var _i3 = 0; _i3 < _arr3.length; _i3++) {
	    var _midpoint = _arr3[_i3];
	    drop.buffer[5] = 4;
	    gl.bindTexture(gl.TEXTURE_2D, drop.A.tex);
	    gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, drop.textureLength, drop.textureLength, gl.RGBA, gl.FLOAT, drop.buffer);
	    var settings = { smooth: 5, precondition: true, ipp: true, midpoint: _midpoint };
	    fall.step(dt, settings);
	    var hit = read(drop.A, drop.textureLength);
	    near(hit[1], contact, 'Center limited by particle spacing');
	    check(hit[5] > 0, 'Contact should not reverse particle velocity');
	    near(hit[7], 0.25, 'Preserve the marker half-spacing');
	    for (var i = 0; i < 8; ++i) {
	      fall.step(dt, settings);
	    }var released = read(drop.A, drop.textureLength);
	    check(released[1] < contact - 0.001 && released[5] < 0, 'Droplet must separate under gravity');
	    near(released[0], 3.5, 'No sideways impulse at the lid');
	    near(released[2], 3.5, 'No lateral drift at the lid');
	  }
	  log('Ceiling contact and release passed for both advection modes.');
	}
	
	try {
	  results.textContent = 'WebGL2';
	  check(gl && gl.getExtension('EXT_color_buffer_float'), 'WebGL2 float render targets required');
	  gl.webgl2 = true;
	  if (gl.getExtension('EXT_float_blend')) run(true);
	  run(false);
	  log('All checks passed.');
	} catch (error) {
	  log('FAILED — ' + error.message);
	  throw error;
	}

/***/ }),
/* 1 */
/***/ (function(module, exports, __webpack_require__) {

	'use strict';
	
	Object.defineProperty(exports, "__esModule", {
	  value: true
	});
	
	var _createClass = function () { function defineProperties(target, props) { for (var i = 0; i < props.length; i++) { var descriptor = props[i]; descriptor.enumerable = descriptor.enumerable || false; descriptor.configurable = true; if ("value" in descriptor) descriptor.writable = true; Object.defineProperty(target, descriptor.key, descriptor); } } return function (Constructor, protoProps, staticProps) { if (protoProps) defineProperties(Constructor.prototype, protoProps); if (staticProps) defineProperties(Constructor, staticProps); return Constructor; }; }();
	
	var _glMatrix = __webpack_require__(2);
	
	function _classCallCheck(instance, Constructor) { if (!(instance instanceof Constructor)) { throw new TypeError("Cannot call a class as a function"); } }
	
	var Bound = function () {
	  function Bound(bounds) {
	    _classCallCheck(this, Bound);
	
	    this.minX = bounds.minX;
	    this.maxX = bounds.maxX;
	    this.minY = bounds.minY;
	    this.maxY = bounds.maxY;
	    this.minZ = bounds.minZ;
	    this.maxZ = bounds.maxZ;
	    this._size = _glMatrix.vec3.fromValues(this.maxX - this.minX, this.maxY - this.minY, this.maxZ - this.minZ);
	  }
	
	  _createClass(Bound, [{
	    key: 'size',
	    value: function size() {
	      _glMatrix.vec3.set(this._size, this.maxX - this.minX, this.maxY - this.minY, this.maxZ - this.minZ);
	      return this._size;
	    }
	  }]);
	
	  return Bound;
	}();
	
	exports.default = Bound;

/***/ }),
/* 2 */
/***/ (function(module, exports, __webpack_require__) {

	/*!
	@fileoverview gl-matrix - High performance matrix and vector operations
	@author Brandon Jones
	@author Colin MacKenzie IV
	@version 2.7.0
	
	Copyright (c) 2015-2018, Brandon Jones, Colin MacKenzie IV.
	
	Permission is hereby granted, free of charge, to any person obtaining a copy
	of this software and associated documentation files (the "Software"), to deal
	in the Software without restriction, including without limitation the rights
	to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
	copies of the Software, and to permit persons to whom the Software is
	furnished to do so, subject to the following conditions:
	
	The above copyright notice and this permission notice shall be included in
	all copies or substantial portions of the Software.
	
	THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
	IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
	FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
	AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
	LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
	OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN
	THE SOFTWARE.
	
	*/
	!function(t,n){if(true)module.exports=n();else if("function"==typeof define&&define.amd)define([],n);else{var r=n();for(var a in r)("object"==typeof exports?exports:t)[a]=r[a]}}("undefined"!=typeof self?self:this,function(){return function(t){var n={};function r(a){if(n[a])return n[a].exports;var e=n[a]={i:a,l:!1,exports:{}};return t[a].call(e.exports,e,e.exports,r),e.l=!0,e.exports}return r.m=t,r.c=n,r.d=function(t,n,a){r.o(t,n)||Object.defineProperty(t,n,{enumerable:!0,get:a})},r.r=function(t){"undefined"!=typeof Symbol&&Symbol.toStringTag&&Object.defineProperty(t,Symbol.toStringTag,{value:"Module"}),Object.defineProperty(t,"__esModule",{value:!0})},r.t=function(t,n){if(1&n&&(t=r(t)),8&n)return t;if(4&n&&"object"==typeof t&&t&&t.__esModule)return t;var a=Object.create(null);if(r.r(a),Object.defineProperty(a,"default",{enumerable:!0,value:t}),2&n&&"string"!=typeof t)for(var e in t)r.d(a,e,function(n){return t[n]}.bind(null,e));return a},r.n=function(t){var n=t&&t.__esModule?function(){return t.default}:function(){return t};return r.d(n,"a",n),n},r.o=function(t,n){return Object.prototype.hasOwnProperty.call(t,n)},r.p="",r(r.s=10)}([function(t,n,r){"use strict";Object.defineProperty(n,"__esModule",{value:!0}),n.setMatrixArrayType=function(t){n.ARRAY_TYPE=t},n.toRadian=function(t){return t*e},n.equals=function(t,n){return Math.abs(t-n)<=a*Math.max(1,Math.abs(t),Math.abs(n))};var a=n.EPSILON=1e-6;n.ARRAY_TYPE="undefined"!=typeof Float32Array?Float32Array:Array,n.RANDOM=Math.random;var e=Math.PI/180},function(t,n,r){"use strict";Object.defineProperty(n,"__esModule",{value:!0}),n.forEach=n.sqrLen=n.len=n.sqrDist=n.dist=n.div=n.mul=n.sub=void 0,n.create=e,n.clone=function(t){var n=new a.ARRAY_TYPE(4);return n[0]=t[0],n[1]=t[1],n[2]=t[2],n[3]=t[3],n},n.fromValues=function(t,n,r,e){var u=new a.ARRAY_TYPE(4);return u[0]=t,u[1]=n,u[2]=r,u[3]=e,u},n.copy=function(t,n){return t[0]=n[0],t[1]=n[1],t[2]=n[2],t[3]=n[3],t},n.set=function(t,n,r,a,e){return t[0]=n,t[1]=r,t[2]=a,t[3]=e,t},n.add=function(t,n,r){return t[0]=n[0]+r[0],t[1]=n[1]+r[1],t[2]=n[2]+r[2],t[3]=n[3]+r[3],t},n.subtract=u,n.multiply=o,n.divide=i,n.ceil=function(t,n){return t[0]=Math.ceil(n[0]),t[1]=Math.ceil(n[1]),t[2]=Math.ceil(n[2]),t[3]=Math.ceil(n[3]),t},n.floor=function(t,n){return t[0]=Math.floor(n[0]),t[1]=Math.floor(n[1]),t[2]=Math.floor(n[2]),t[3]=Math.floor(n[3]),t},n.min=function(t,n,r){return t[0]=Math.min(n[0],r[0]),t[1]=Math.min(n[1],r[1]),t[2]=Math.min(n[2],r[2]),t[3]=Math.min(n[3],r[3]),t},n.max=function(t,n,r){return t[0]=Math.max(n[0],r[0]),t[1]=Math.max(n[1],r[1]),t[2]=Math.max(n[2],r[2]),t[3]=Math.max(n[3],r[3]),t},n.round=function(t,n){return t[0]=Math.round(n[0]),t[1]=Math.round(n[1]),t[2]=Math.round(n[2]),t[3]=Math.round(n[3]),t},n.scale=function(t,n,r){return t[0]=n[0]*r,t[1]=n[1]*r,t[2]=n[2]*r,t[3]=n[3]*r,t},n.scaleAndAdd=function(t,n,r,a){return t[0]=n[0]+r[0]*a,t[1]=n[1]+r[1]*a,t[2]=n[2]+r[2]*a,t[3]=n[3]+r[3]*a,t},n.distance=s,n.squaredDistance=c,n.length=f,n.squaredLength=M,n.negate=function(t,n){return t[0]=-n[0],t[1]=-n[1],t[2]=-n[2],t[3]=-n[3],t},n.inverse=function(t,n){return t[0]=1/n[0],t[1]=1/n[1],t[2]=1/n[2],t[3]=1/n[3],t},n.normalize=function(t,n){var r=n[0],a=n[1],e=n[2],u=n[3],o=r*r+a*a+e*e+u*u;o>0&&(o=1/Math.sqrt(o),t[0]=r*o,t[1]=a*o,t[2]=e*o,t[3]=u*o);return t},n.dot=function(t,n){return t[0]*n[0]+t[1]*n[1]+t[2]*n[2]+t[3]*n[3]},n.lerp=function(t,n,r,a){var e=n[0],u=n[1],o=n[2],i=n[3];return t[0]=e+a*(r[0]-e),t[1]=u+a*(r[1]-u),t[2]=o+a*(r[2]-o),t[3]=i+a*(r[3]-i),t},n.random=function(t,n){var r,e,u,o,i,s;n=n||1;do{r=2*a.RANDOM()-1,e=2*a.RANDOM()-1,i=r*r+e*e}while(i>=1);do{u=2*a.RANDOM()-1,o=2*a.RANDOM()-1,s=u*u+o*o}while(s>=1);var c=Math.sqrt((1-i)/s);return t[0]=n*r,t[1]=n*e,t[2]=n*u*c,t[3]=n*o*c,t},n.transformMat4=function(t,n,r){var a=n[0],e=n[1],u=n[2],o=n[3];return t[0]=r[0]*a+r[4]*e+r[8]*u+r[12]*o,t[1]=r[1]*a+r[5]*e+r[9]*u+r[13]*o,t[2]=r[2]*a+r[6]*e+r[10]*u+r[14]*o,t[3]=r[3]*a+r[7]*e+r[11]*u+r[15]*o,t},n.transformQuat=function(t,n,r){var a=n[0],e=n[1],u=n[2],o=r[0],i=r[1],s=r[2],c=r[3],f=c*a+i*u-s*e,M=c*e+s*a-o*u,h=c*u+o*e-i*a,l=-o*a-i*e-s*u;return t[0]=f*c+l*-o+M*-s-h*-i,t[1]=M*c+l*-i+h*-o-f*-s,t[2]=h*c+l*-s+f*-i-M*-o,t[3]=n[3],t},n.str=function(t){return"vec4("+t[0]+", "+t[1]+", "+t[2]+", "+t[3]+")"},n.exactEquals=function(t,n){return t[0]===n[0]&&t[1]===n[1]&&t[2]===n[2]&&t[3]===n[3]},n.equals=function(t,n){var r=t[0],e=t[1],u=t[2],o=t[3],i=n[0],s=n[1],c=n[2],f=n[3];return Math.abs(r-i)<=a.EPSILON*Math.max(1,Math.abs(r),Math.abs(i))&&Math.abs(e-s)<=a.EPSILON*Math.max(1,Math.abs(e),Math.abs(s))&&Math.abs(u-c)<=a.EPSILON*Math.max(1,Math.abs(u),Math.abs(c))&&Math.abs(o-f)<=a.EPSILON*Math.max(1,Math.abs(o),Math.abs(f))};var a=function(t){if(t&&t.__esModule)return t;var n={};if(null!=t)for(var r in t)Object.prototype.hasOwnProperty.call(t,r)&&(n[r]=t[r]);return n.default=t,n}(r(0));function e(){var t=new a.ARRAY_TYPE(4);return a.ARRAY_TYPE!=Float32Array&&(t[0]=0,t[1]=0,t[2]=0,t[3]=0),t}function u(t,n,r){return t[0]=n[0]-r[0],t[1]=n[1]-r[1],t[2]=n[2]-r[2],t[3]=n[3]-r[3],t}function o(t,n,r){return t[0]=n[0]*r[0],t[1]=n[1]*r[1],t[2]=n[2]*r[2],t[3]=n[3]*r[3],t}function i(t,n,r){return t[0]=n[0]/r[0],t[1]=n[1]/r[1],t[2]=n[2]/r[2],t[3]=n[3]/r[3],t}function s(t,n){var r=n[0]-t[0],a=n[1]-t[1],e=n[2]-t[2],u=n[3]-t[3];return Math.sqrt(r*r+a*a+e*e+u*u)}function c(t,n){var r=n[0]-t[0],a=n[1]-t[1],e=n[2]-t[2],u=n[3]-t[3];return r*r+a*a+e*e+u*u}function f(t){var n=t[0],r=t[1],a=t[2],e=t[3];return Math.sqrt(n*n+r*r+a*a+e*e)}function M(t){var n=t[0],r=t[1],a=t[2],e=t[3];return n*n+r*r+a*a+e*e}n.sub=u,n.mul=o,n.div=i,n.dist=s,n.sqrDist=c,n.len=f,n.sqrLen=M,n.forEach=function(){var t=e();return function(n,r,a,e,u,o){var i=void 0,s=void 0;for(r||(r=4),a||(a=0),s=e?Math.min(e*r+a,n.length):n.length,i=a;i<s;i+=r)t[0]=n[i],t[1]=n[i+1],t[2]=n[i+2],t[3]=n[i+3],u(t,t,o),n[i]=t[0],n[i+1]=t[1],n[i+2]=t[2],n[i+3]=t[3];return n}}()},function(t,n,r){"use strict";Object.defineProperty(n,"__esModule",{value:!0}),n.forEach=n.sqrLen=n.len=n.sqrDist=n.dist=n.div=n.mul=n.sub=void 0,n.create=e,n.clone=function(t){var n=new a.ARRAY_TYPE(3);return n[0]=t[0],n[1]=t[1],n[2]=t[2],n},n.length=u,n.fromValues=o,n.copy=function(t,n){return t[0]=n[0],t[1]=n[1],t[2]=n[2],t},n.set=function(t,n,r,a){return t[0]=n,t[1]=r,t[2]=a,t},n.add=function(t,n,r){return t[0]=n[0]+r[0],t[1]=n[1]+r[1],t[2]=n[2]+r[2],t},n.subtract=i,n.multiply=s,n.divide=c,n.ceil=function(t,n){return t[0]=Math.ceil(n[0]),t[1]=Math.ceil(n[1]),t[2]=Math.ceil(n[2]),t},n.floor=function(t,n){return t[0]=Math.floor(n[0]),t[1]=Math.floor(n[1]),t[2]=Math.floor(n[2]),t},n.min=function(t,n,r){return t[0]=Math.min(n[0],r[0]),t[1]=Math.min(n[1],r[1]),t[2]=Math.min(n[2],r[2]),t},n.max=function(t,n,r){return t[0]=Math.max(n[0],r[0]),t[1]=Math.max(n[1],r[1]),t[2]=Math.max(n[2],r[2]),t},n.round=function(t,n){return t[0]=Math.round(n[0]),t[1]=Math.round(n[1]),t[2]=Math.round(n[2]),t},n.scale=function(t,n,r){return t[0]=n[0]*r,t[1]=n[1]*r,t[2]=n[2]*r,t},n.scaleAndAdd=function(t,n,r,a){return t[0]=n[0]+r[0]*a,t[1]=n[1]+r[1]*a,t[2]=n[2]+r[2]*a,t},n.distance=f,n.squaredDistance=M,n.squaredLength=h,n.negate=function(t,n){return t[0]=-n[0],t[1]=-n[1],t[2]=-n[2],t},n.inverse=function(t,n){return t[0]=1/n[0],t[1]=1/n[1],t[2]=1/n[2],t},n.normalize=l,n.dot=v,n.cross=function(t,n,r){var a=n[0],e=n[1],u=n[2],o=r[0],i=r[1],s=r[2];return t[0]=e*s-u*i,t[1]=u*o-a*s,t[2]=a*i-e*o,t},n.lerp=function(t,n,r,a){var e=n[0],u=n[1],o=n[2];return t[0]=e+a*(r[0]-e),t[1]=u+a*(r[1]-u),t[2]=o+a*(r[2]-o),t},n.hermite=function(t,n,r,a,e,u){var o=u*u,i=o*(2*u-3)+1,s=o*(u-2)+u,c=o*(u-1),f=o*(3-2*u);return t[0]=n[0]*i+r[0]*s+a[0]*c+e[0]*f,t[1]=n[1]*i+r[1]*s+a[1]*c+e[1]*f,t[2]=n[2]*i+r[2]*s+a[2]*c+e[2]*f,t},n.bezier=function(t,n,r,a,e,u){var o=1-u,i=o*o,s=u*u,c=i*o,f=3*u*i,M=3*s*o,h=s*u;return t[0]=n[0]*c+r[0]*f+a[0]*M+e[0]*h,t[1]=n[1]*c+r[1]*f+a[1]*M+e[1]*h,t[2]=n[2]*c+r[2]*f+a[2]*M+e[2]*h,t},n.random=function(t,n){n=n||1;var r=2*a.RANDOM()*Math.PI,e=2*a.RANDOM()-1,u=Math.sqrt(1-e*e)*n;return t[0]=Math.cos(r)*u,t[1]=Math.sin(r)*u,t[2]=e*n,t},n.transformMat4=function(t,n,r){var a=n[0],e=n[1],u=n[2],o=r[3]*a+r[7]*e+r[11]*u+r[15];return o=o||1,t[0]=(r[0]*a+r[4]*e+r[8]*u+r[12])/o,t[1]=(r[1]*a+r[5]*e+r[9]*u+r[13])/o,t[2]=(r[2]*a+r[6]*e+r[10]*u+r[14])/o,t},n.transformMat3=function(t,n,r){var a=n[0],e=n[1],u=n[2];return t[0]=a*r[0]+e*r[3]+u*r[6],t[1]=a*r[1]+e*r[4]+u*r[7],t[2]=a*r[2]+e*r[5]+u*r[8],t},n.transformQuat=function(t,n,r){var a=r[0],e=r[1],u=r[2],o=r[3],i=n[0],s=n[1],c=n[2],f=e*c-u*s,M=u*i-a*c,h=a*s-e*i,l=e*h-u*M,v=u*f-a*h,d=a*M-e*f,b=2*o;return f*=b,M*=b,h*=b,l*=2,v*=2,d*=2,t[0]=i+f+l,t[1]=s+M+v,t[2]=c+h+d,t},n.rotateX=function(t,n,r,a){var e=[],u=[];return e[0]=n[0]-r[0],e[1]=n[1]-r[1],e[2]=n[2]-r[2],u[0]=e[0],u[1]=e[1]*Math.cos(a)-e[2]*Math.sin(a),u[2]=e[1]*Math.sin(a)+e[2]*Math.cos(a),t[0]=u[0]+r[0],t[1]=u[1]+r[1],t[2]=u[2]+r[2],t},n.rotateY=function(t,n,r,a){var e=[],u=[];return e[0]=n[0]-r[0],e[1]=n[1]-r[1],e[2]=n[2]-r[2],u[0]=e[2]*Math.sin(a)+e[0]*Math.cos(a),u[1]=e[1],u[2]=e[2]*Math.cos(a)-e[0]*Math.sin(a),t[0]=u[0]+r[0],t[1]=u[1]+r[1],t[2]=u[2]+r[2],t},n.rotateZ=function(t,n,r,a){var e=[],u=[];return e[0]=n[0]-r[0],e[1]=n[1]-r[1],e[2]=n[2]-r[2],u[0]=e[0]*Math.cos(a)-e[1]*Math.sin(a),u[1]=e[0]*Math.sin(a)+e[1]*Math.cos(a),u[2]=e[2],t[0]=u[0]+r[0],t[1]=u[1]+r[1],t[2]=u[2]+r[2],t},n.angle=function(t,n){var r=o(t[0],t[1],t[2]),a=o(n[0],n[1],n[2]);l(r,r),l(a,a);var e=v(r,a);return e>1?0:e<-1?Math.PI:Math.acos(e)},n.str=function(t){return"vec3("+t[0]+", "+t[1]+", "+t[2]+")"},n.exactEquals=function(t,n){return t[0]===n[0]&&t[1]===n[1]&&t[2]===n[2]},n.equals=function(t,n){var r=t[0],e=t[1],u=t[2],o=n[0],i=n[1],s=n[2];return Math.abs(r-o)<=a.EPSILON*Math.max(1,Math.abs(r),Math.abs(o))&&Math.abs(e-i)<=a.EPSILON*Math.max(1,Math.abs(e),Math.abs(i))&&Math.abs(u-s)<=a.EPSILON*Math.max(1,Math.abs(u),Math.abs(s))};var a=function(t){if(t&&t.__esModule)return t;var n={};if(null!=t)for(var r in t)Object.prototype.hasOwnProperty.call(t,r)&&(n[r]=t[r]);return n.default=t,n}(r(0));function e(){var t=new a.ARRAY_TYPE(3);return a.ARRAY_TYPE!=Float32Array&&(t[0]=0,t[1]=0,t[2]=0),t}function u(t){var n=t[0],r=t[1],a=t[2];return Math.sqrt(n*n+r*r+a*a)}function o(t,n,r){var e=new a.ARRAY_TYPE(3);return e[0]=t,e[1]=n,e[2]=r,e}function i(t,n,r){return t[0]=n[0]-r[0],t[1]=n[1]-r[1],t[2]=n[2]-r[2],t}function s(t,n,r){return t[0]=n[0]*r[0],t[1]=n[1]*r[1],t[2]=n[2]*r[2],t}function c(t,n,r){return t[0]=n[0]/r[0],t[1]=n[1]/r[1],t[2]=n[2]/r[2],t}function f(t,n){var r=n[0]-t[0],a=n[1]-t[1],e=n[2]-t[2];return Math.sqrt(r*r+a*a+e*e)}function M(t,n){var r=n[0]-t[0],a=n[1]-t[1],e=n[2]-t[2];return r*r+a*a+e*e}function h(t){var n=t[0],r=t[1],a=t[2];return n*n+r*r+a*a}function l(t,n){var r=n[0],a=n[1],e=n[2],u=r*r+a*a+e*e;return u>0&&(u=1/Math.sqrt(u),t[0]=n[0]*u,t[1]=n[1]*u,t[2]=n[2]*u),t}function v(t,n){return t[0]*n[0]+t[1]*n[1]+t[2]*n[2]}n.sub=i,n.mul=s,n.div=c,n.dist=f,n.sqrDist=M,n.len=u,n.sqrLen=h,n.forEach=function(){var t=e();return function(n,r,a,e,u,o){var i=void 0,s=void 0;for(r||(r=3),a||(a=0),s=e?Math.min(e*r+a,n.length):n.length,i=a;i<s;i+=r)t[0]=n[i],t[1]=n[i+1],t[2]=n[i+2],u(t,t,o),n[i]=t[0],n[i+1]=t[1],n[i+2]=t[2];return n}}()},function(t,n,r){"use strict";Object.defineProperty(n,"__esModule",{value:!0}),n.setAxes=n.sqlerp=n.rotationTo=n.equals=n.exactEquals=n.normalize=n.sqrLen=n.squaredLength=n.len=n.length=n.lerp=n.dot=n.scale=n.mul=n.add=n.set=n.copy=n.fromValues=n.clone=void 0,n.create=s,n.identity=function(t){return t[0]=0,t[1]=0,t[2]=0,t[3]=1,t},n.setAxisAngle=c,n.getAxisAngle=function(t,n){var r=2*Math.acos(n[3]),e=Math.sin(r/2);e>a.EPSILON?(t[0]=n[0]/e,t[1]=n[1]/e,t[2]=n[2]/e):(t[0]=1,t[1]=0,t[2]=0);return r},n.multiply=f,n.rotateX=function(t,n,r){r*=.5;var a=n[0],e=n[1],u=n[2],o=n[3],i=Math.sin(r),s=Math.cos(r);return t[0]=a*s+o*i,t[1]=e*s+u*i,t[2]=u*s-e*i,t[3]=o*s-a*i,t},n.rotateY=function(t,n,r){r*=.5;var a=n[0],e=n[1],u=n[2],o=n[3],i=Math.sin(r),s=Math.cos(r);return t[0]=a*s-u*i,t[1]=e*s+o*i,t[2]=u*s+a*i,t[3]=o*s-e*i,t},n.rotateZ=function(t,n,r){r*=.5;var a=n[0],e=n[1],u=n[2],o=n[3],i=Math.sin(r),s=Math.cos(r);return t[0]=a*s+e*i,t[1]=e*s-a*i,t[2]=u*s+o*i,t[3]=o*s-u*i,t},n.calculateW=function(t,n){var r=n[0],a=n[1],e=n[2];return t[0]=r,t[1]=a,t[2]=e,t[3]=Math.sqrt(Math.abs(1-r*r-a*a-e*e)),t},n.slerp=M,n.random=function(t){var n=a.RANDOM(),r=a.RANDOM(),e=a.RANDOM(),u=Math.sqrt(1-n),o=Math.sqrt(n);return t[0]=u*Math.sin(2*Math.PI*r),t[1]=u*Math.cos(2*Math.PI*r),t[2]=o*Math.sin(2*Math.PI*e),t[3]=o*Math.cos(2*Math.PI*e),t},n.invert=function(t,n){var r=n[0],a=n[1],e=n[2],u=n[3],o=r*r+a*a+e*e+u*u,i=o?1/o:0;return t[0]=-r*i,t[1]=-a*i,t[2]=-e*i,t[3]=u*i,t},n.conjugate=function(t,n){return t[0]=-n[0],t[1]=-n[1],t[2]=-n[2],t[3]=n[3],t},n.fromMat3=h,n.fromEuler=function(t,n,r,a){var e=.5*Math.PI/180;n*=e,r*=e,a*=e;var u=Math.sin(n),o=Math.cos(n),i=Math.sin(r),s=Math.cos(r),c=Math.sin(a),f=Math.cos(a);return t[0]=u*s*f-o*i*c,t[1]=o*i*f+u*s*c,t[2]=o*s*c-u*i*f,t[3]=o*s*f+u*i*c,t},n.str=function(t){return"quat("+t[0]+", "+t[1]+", "+t[2]+", "+t[3]+")"};var a=i(r(0)),e=i(r(5)),u=i(r(2)),o=i(r(1));function i(t){if(t&&t.__esModule)return t;var n={};if(null!=t)for(var r in t)Object.prototype.hasOwnProperty.call(t,r)&&(n[r]=t[r]);return n.default=t,n}function s(){var t=new a.ARRAY_TYPE(4);return a.ARRAY_TYPE!=Float32Array&&(t[0]=0,t[1]=0,t[2]=0),t[3]=1,t}function c(t,n,r){r*=.5;var a=Math.sin(r);return t[0]=a*n[0],t[1]=a*n[1],t[2]=a*n[2],t[3]=Math.cos(r),t}function f(t,n,r){var a=n[0],e=n[1],u=n[2],o=n[3],i=r[0],s=r[1],c=r[2],f=r[3];return t[0]=a*f+o*i+e*c-u*s,t[1]=e*f+o*s+u*i-a*c,t[2]=u*f+o*c+a*s-e*i,t[3]=o*f-a*i-e*s-u*c,t}function M(t,n,r,e){var u=n[0],o=n[1],i=n[2],s=n[3],c=r[0],f=r[1],M=r[2],h=r[3],l=void 0,v=void 0,d=void 0,b=void 0,m=void 0;return(v=u*c+o*f+i*M+s*h)<0&&(v=-v,c=-c,f=-f,M=-M,h=-h),1-v>a.EPSILON?(l=Math.acos(v),d=Math.sin(l),b=Math.sin((1-e)*l)/d,m=Math.sin(e*l)/d):(b=1-e,m=e),t[0]=b*u+m*c,t[1]=b*o+m*f,t[2]=b*i+m*M,t[3]=b*s+m*h,t}function h(t,n){var r=n[0]+n[4]+n[8],a=void 0;if(r>0)a=Math.sqrt(r+1),t[3]=.5*a,a=.5/a,t[0]=(n[5]-n[7])*a,t[1]=(n[6]-n[2])*a,t[2]=(n[1]-n[3])*a;else{var e=0;n[4]>n[0]&&(e=1),n[8]>n[3*e+e]&&(e=2);var u=(e+1)%3,o=(e+2)%3;a=Math.sqrt(n[3*e+e]-n[3*u+u]-n[3*o+o]+1),t[e]=.5*a,a=.5/a,t[3]=(n[3*u+o]-n[3*o+u])*a,t[u]=(n[3*u+e]+n[3*e+u])*a,t[o]=(n[3*o+e]+n[3*e+o])*a}return t}n.clone=o.clone,n.fromValues=o.fromValues,n.copy=o.copy,n.set=o.set,n.add=o.add,n.mul=f,n.scale=o.scale,n.dot=o.dot,n.lerp=o.lerp;var l=n.length=o.length,v=(n.len=l,n.squaredLength=o.squaredLength),d=(n.sqrLen=v,n.normalize=o.normalize);n.exactEquals=o.exactEquals,n.equals=o.equals,n.rotationTo=function(){var t=u.create(),n=u.fromValues(1,0,0),r=u.fromValues(0,1,0);return function(a,e,o){var i=u.dot(e,o);return i<-.999999?(u.cross(t,n,e),u.len(t)<1e-6&&u.cross(t,r,e),u.normalize(t,t),c(a,t,Math.PI),a):i>.999999?(a[0]=0,a[1]=0,a[2]=0,a[3]=1,a):(u.cross(t,e,o),a[0]=t[0],a[1]=t[1],a[2]=t[2],a[3]=1+i,d(a,a))}}(),n.sqlerp=function(){var t=s(),n=s();return function(r,a,e,u,o,i){return M(t,a,o,i),M(n,e,u,i),M(r,t,n,2*i*(1-i)),r}}(),n.setAxes=function(){var t=e.create();return function(n,r,a,e){return t[0]=a[0],t[3]=a[1],t[6]=a[2],t[1]=e[0],t[4]=e[1],t[7]=e[2],t[2]=-r[0],t[5]=-r[1],t[8]=-r[2],d(n,h(n,t))}}()},function(t,n,r){"use strict";Object.defineProperty(n,"__esModule",{value:!0}),n.sub=n.mul=void 0,n.create=function(){var t=new a.ARRAY_TYPE(16);a.ARRAY_TYPE!=Float32Array&&(t[1]=0,t[2]=0,t[3]=0,t[4]=0,t[6]=0,t[7]=0,t[8]=0,t[9]=0,t[11]=0,t[12]=0,t[13]=0,t[14]=0);return t[0]=1,t[5]=1,t[10]=1,t[15]=1,t},n.clone=function(t){var n=new a.ARRAY_TYPE(16);return n[0]=t[0],n[1]=t[1],n[2]=t[2],n[3]=t[3],n[4]=t[4],n[5]=t[5],n[6]=t[6],n[7]=t[7],n[8]=t[8],n[9]=t[9],n[10]=t[10],n[11]=t[11],n[12]=t[12],n[13]=t[13],n[14]=t[14],n[15]=t[15],n},n.copy=function(t,n){return t[0]=n[0],t[1]=n[1],t[2]=n[2],t[3]=n[3],t[4]=n[4],t[5]=n[5],t[6]=n[6],t[7]=n[7],t[8]=n[8],t[9]=n[9],t[10]=n[10],t[11]=n[11],t[12]=n[12],t[13]=n[13],t[14]=n[14],t[15]=n[15],t},n.fromValues=function(t,n,r,e,u,o,i,s,c,f,M,h,l,v,d,b){var m=new a.ARRAY_TYPE(16);return m[0]=t,m[1]=n,m[2]=r,m[3]=e,m[4]=u,m[5]=o,m[6]=i,m[7]=s,m[8]=c,m[9]=f,m[10]=M,m[11]=h,m[12]=l,m[13]=v,m[14]=d,m[15]=b,m},n.set=function(t,n,r,a,e,u,o,i,s,c,f,M,h,l,v,d,b){return t[0]=n,t[1]=r,t[2]=a,t[3]=e,t[4]=u,t[5]=o,t[6]=i,t[7]=s,t[8]=c,t[9]=f,t[10]=M,t[11]=h,t[12]=l,t[13]=v,t[14]=d,t[15]=b,t},n.identity=e,n.transpose=function(t,n){if(t===n){var r=n[1],a=n[2],e=n[3],u=n[6],o=n[7],i=n[11];t[1]=n[4],t[2]=n[8],t[3]=n[12],t[4]=r,t[6]=n[9],t[7]=n[13],t[8]=a,t[9]=u,t[11]=n[14],t[12]=e,t[13]=o,t[14]=i}else t[0]=n[0],t[1]=n[4],t[2]=n[8],t[3]=n[12],t[4]=n[1],t[5]=n[5],t[6]=n[9],t[7]=n[13],t[8]=n[2],t[9]=n[6],t[10]=n[10],t[11]=n[14],t[12]=n[3],t[13]=n[7],t[14]=n[11],t[15]=n[15];return t},n.invert=function(t,n){var r=n[0],a=n[1],e=n[2],u=n[3],o=n[4],i=n[5],s=n[6],c=n[7],f=n[8],M=n[9],h=n[10],l=n[11],v=n[12],d=n[13],b=n[14],m=n[15],p=r*i-a*o,P=r*s-e*o,A=r*c-u*o,E=a*s-e*i,O=a*c-u*i,R=e*c-u*s,y=f*d-M*v,q=f*b-h*v,x=f*m-l*v,_=M*b-h*d,Y=M*m-l*d,L=h*m-l*b,S=p*L-P*Y+A*_+E*x-O*q+R*y;if(!S)return null;return S=1/S,t[0]=(i*L-s*Y+c*_)*S,t[1]=(e*Y-a*L-u*_)*S,t[2]=(d*R-b*O+m*E)*S,t[3]=(h*O-M*R-l*E)*S,t[4]=(s*x-o*L-c*q)*S,t[5]=(r*L-e*x+u*q)*S,t[6]=(b*A-v*R-m*P)*S,t[7]=(f*R-h*A+l*P)*S,t[8]=(o*Y-i*x+c*y)*S,t[9]=(a*x-r*Y-u*y)*S,t[10]=(v*O-d*A+m*p)*S,t[11]=(M*A-f*O-l*p)*S,t[12]=(i*q-o*_-s*y)*S,t[13]=(r*_-a*q+e*y)*S,t[14]=(d*P-v*E-b*p)*S,t[15]=(f*E-M*P+h*p)*S,t},n.adjoint=function(t,n){var r=n[0],a=n[1],e=n[2],u=n[3],o=n[4],i=n[5],s=n[6],c=n[7],f=n[8],M=n[9],h=n[10],l=n[11],v=n[12],d=n[13],b=n[14],m=n[15];return t[0]=i*(h*m-l*b)-M*(s*m-c*b)+d*(s*l-c*h),t[1]=-(a*(h*m-l*b)-M*(e*m-u*b)+d*(e*l-u*h)),t[2]=a*(s*m-c*b)-i*(e*m-u*b)+d*(e*c-u*s),t[3]=-(a*(s*l-c*h)-i*(e*l-u*h)+M*(e*c-u*s)),t[4]=-(o*(h*m-l*b)-f*(s*m-c*b)+v*(s*l-c*h)),t[5]=r*(h*m-l*b)-f*(e*m-u*b)+v*(e*l-u*h),t[6]=-(r*(s*m-c*b)-o*(e*m-u*b)+v*(e*c-u*s)),t[7]=r*(s*l-c*h)-o*(e*l-u*h)+f*(e*c-u*s),t[8]=o*(M*m-l*d)-f*(i*m-c*d)+v*(i*l-c*M),t[9]=-(r*(M*m-l*d)-f*(a*m-u*d)+v*(a*l-u*M)),t[10]=r*(i*m-c*d)-o*(a*m-u*d)+v*(a*c-u*i),t[11]=-(r*(i*l-c*M)-o*(a*l-u*M)+f*(a*c-u*i)),t[12]=-(o*(M*b-h*d)-f*(i*b-s*d)+v*(i*h-s*M)),t[13]=r*(M*b-h*d)-f*(a*b-e*d)+v*(a*h-e*M),t[14]=-(r*(i*b-s*d)-o*(a*b-e*d)+v*(a*s-e*i)),t[15]=r*(i*h-s*M)-o*(a*h-e*M)+f*(a*s-e*i),t},n.determinant=function(t){var n=t[0],r=t[1],a=t[2],e=t[3],u=t[4],o=t[5],i=t[6],s=t[7],c=t[8],f=t[9],M=t[10],h=t[11],l=t[12],v=t[13],d=t[14],b=t[15];return(n*o-r*u)*(M*b-h*d)-(n*i-a*u)*(f*b-h*v)+(n*s-e*u)*(f*d-M*v)+(r*i-a*o)*(c*b-h*l)-(r*s-e*o)*(c*d-M*l)+(a*s-e*i)*(c*v-f*l)},n.multiply=u,n.translate=function(t,n,r){var a=r[0],e=r[1],u=r[2],o=void 0,i=void 0,s=void 0,c=void 0,f=void 0,M=void 0,h=void 0,l=void 0,v=void 0,d=void 0,b=void 0,m=void 0;n===t?(t[12]=n[0]*a+n[4]*e+n[8]*u+n[12],t[13]=n[1]*a+n[5]*e+n[9]*u+n[13],t[14]=n[2]*a+n[6]*e+n[10]*u+n[14],t[15]=n[3]*a+n[7]*e+n[11]*u+n[15]):(o=n[0],i=n[1],s=n[2],c=n[3],f=n[4],M=n[5],h=n[6],l=n[7],v=n[8],d=n[9],b=n[10],m=n[11],t[0]=o,t[1]=i,t[2]=s,t[3]=c,t[4]=f,t[5]=M,t[6]=h,t[7]=l,t[8]=v,t[9]=d,t[10]=b,t[11]=m,t[12]=o*a+f*e+v*u+n[12],t[13]=i*a+M*e+d*u+n[13],t[14]=s*a+h*e+b*u+n[14],t[15]=c*a+l*e+m*u+n[15]);return t},n.scale=function(t,n,r){var a=r[0],e=r[1],u=r[2];return t[0]=n[0]*a,t[1]=n[1]*a,t[2]=n[2]*a,t[3]=n[3]*a,t[4]=n[4]*e,t[5]=n[5]*e,t[6]=n[6]*e,t[7]=n[7]*e,t[8]=n[8]*u,t[9]=n[9]*u,t[10]=n[10]*u,t[11]=n[11]*u,t[12]=n[12],t[13]=n[13],t[14]=n[14],t[15]=n[15],t},n.rotate=function(t,n,r,e){var u=e[0],o=e[1],i=e[2],s=Math.sqrt(u*u+o*o+i*i),c=void 0,f=void 0,M=void 0,h=void 0,l=void 0,v=void 0,d=void 0,b=void 0,m=void 0,p=void 0,P=void 0,A=void 0,E=void 0,O=void 0,R=void 0,y=void 0,q=void 0,x=void 0,_=void 0,Y=void 0,L=void 0,S=void 0,w=void 0,I=void 0;if(s<a.EPSILON)return null;u*=s=1/s,o*=s,i*=s,c=Math.sin(r),f=Math.cos(r),M=1-f,h=n[0],l=n[1],v=n[2],d=n[3],b=n[4],m=n[5],p=n[6],P=n[7],A=n[8],E=n[9],O=n[10],R=n[11],y=u*u*M+f,q=o*u*M+i*c,x=i*u*M-o*c,_=u*o*M-i*c,Y=o*o*M+f,L=i*o*M+u*c,S=u*i*M+o*c,w=o*i*M-u*c,I=i*i*M+f,t[0]=h*y+b*q+A*x,t[1]=l*y+m*q+E*x,t[2]=v*y+p*q+O*x,t[3]=d*y+P*q+R*x,t[4]=h*_+b*Y+A*L,t[5]=l*_+m*Y+E*L,t[6]=v*_+p*Y+O*L,t[7]=d*_+P*Y+R*L,t[8]=h*S+b*w+A*I,t[9]=l*S+m*w+E*I,t[10]=v*S+p*w+O*I,t[11]=d*S+P*w+R*I,n!==t&&(t[12]=n[12],t[13]=n[13],t[14]=n[14],t[15]=n[15]);return t},n.rotateX=function(t,n,r){var a=Math.sin(r),e=Math.cos(r),u=n[4],o=n[5],i=n[6],s=n[7],c=n[8],f=n[9],M=n[10],h=n[11];n!==t&&(t[0]=n[0],t[1]=n[1],t[2]=n[2],t[3]=n[3],t[12]=n[12],t[13]=n[13],t[14]=n[14],t[15]=n[15]);return t[4]=u*e+c*a,t[5]=o*e+f*a,t[6]=i*e+M*a,t[7]=s*e+h*a,t[8]=c*e-u*a,t[9]=f*e-o*a,t[10]=M*e-i*a,t[11]=h*e-s*a,t},n.rotateY=function(t,n,r){var a=Math.sin(r),e=Math.cos(r),u=n[0],o=n[1],i=n[2],s=n[3],c=n[8],f=n[9],M=n[10],h=n[11];n!==t&&(t[4]=n[4],t[5]=n[5],t[6]=n[6],t[7]=n[7],t[12]=n[12],t[13]=n[13],t[14]=n[14],t[15]=n[15]);return t[0]=u*e-c*a,t[1]=o*e-f*a,t[2]=i*e-M*a,t[3]=s*e-h*a,t[8]=u*a+c*e,t[9]=o*a+f*e,t[10]=i*a+M*e,t[11]=s*a+h*e,t},n.rotateZ=function(t,n,r){var a=Math.sin(r),e=Math.cos(r),u=n[0],o=n[1],i=n[2],s=n[3],c=n[4],f=n[5],M=n[6],h=n[7];n!==t&&(t[8]=n[8],t[9]=n[9],t[10]=n[10],t[11]=n[11],t[12]=n[12],t[13]=n[13],t[14]=n[14],t[15]=n[15]);return t[0]=u*e+c*a,t[1]=o*e+f*a,t[2]=i*e+M*a,t[3]=s*e+h*a,t[4]=c*e-u*a,t[5]=f*e-o*a,t[6]=M*e-i*a,t[7]=h*e-s*a,t},n.fromTranslation=function(t,n){return t[0]=1,t[1]=0,t[2]=0,t[3]=0,t[4]=0,t[5]=1,t[6]=0,t[7]=0,t[8]=0,t[9]=0,t[10]=1,t[11]=0,t[12]=n[0],t[13]=n[1],t[14]=n[2],t[15]=1,t},n.fromScaling=function(t,n){return t[0]=n[0],t[1]=0,t[2]=0,t[3]=0,t[4]=0,t[5]=n[1],t[6]=0,t[7]=0,t[8]=0,t[9]=0,t[10]=n[2],t[11]=0,t[12]=0,t[13]=0,t[14]=0,t[15]=1,t},n.fromRotation=function(t,n,r){var e=r[0],u=r[1],o=r[2],i=Math.sqrt(e*e+u*u+o*o),s=void 0,c=void 0,f=void 0;if(i<a.EPSILON)return null;return e*=i=1/i,u*=i,o*=i,s=Math.sin(n),c=Math.cos(n),f=1-c,t[0]=e*e*f+c,t[1]=u*e*f+o*s,t[2]=o*e*f-u*s,t[3]=0,t[4]=e*u*f-o*s,t[5]=u*u*f+c,t[6]=o*u*f+e*s,t[7]=0,t[8]=e*o*f+u*s,t[9]=u*o*f-e*s,t[10]=o*o*f+c,t[11]=0,t[12]=0,t[13]=0,t[14]=0,t[15]=1,t},n.fromXRotation=function(t,n){var r=Math.sin(n),a=Math.cos(n);return t[0]=1,t[1]=0,t[2]=0,t[3]=0,t[4]=0,t[5]=a,t[6]=r,t[7]=0,t[8]=0,t[9]=-r,t[10]=a,t[11]=0,t[12]=0,t[13]=0,t[14]=0,t[15]=1,t},n.fromYRotation=function(t,n){var r=Math.sin(n),a=Math.cos(n);return t[0]=a,t[1]=0,t[2]=-r,t[3]=0,t[4]=0,t[5]=1,t[6]=0,t[7]=0,t[8]=r,t[9]=0,t[10]=a,t[11]=0,t[12]=0,t[13]=0,t[14]=0,t[15]=1,t},n.fromZRotation=function(t,n){var r=Math.sin(n),a=Math.cos(n);return t[0]=a,t[1]=r,t[2]=0,t[3]=0,t[4]=-r,t[5]=a,t[6]=0,t[7]=0,t[8]=0,t[9]=0,t[10]=1,t[11]=0,t[12]=0,t[13]=0,t[14]=0,t[15]=1,t},n.fromRotationTranslation=o,n.fromQuat2=function(t,n){var r=new a.ARRAY_TYPE(3),e=-n[0],u=-n[1],i=-n[2],s=n[3],c=n[4],f=n[5],M=n[6],h=n[7],l=e*e+u*u+i*i+s*s;l>0?(r[0]=2*(c*s+h*e+f*i-M*u)/l,r[1]=2*(f*s+h*u+M*e-c*i)/l,r[2]=2*(M*s+h*i+c*u-f*e)/l):(r[0]=2*(c*s+h*e+f*i-M*u),r[1]=2*(f*s+h*u+M*e-c*i),r[2]=2*(M*s+h*i+c*u-f*e));return o(t,n,r),t},n.getTranslation=function(t,n){return t[0]=n[12],t[1]=n[13],t[2]=n[14],t},n.getScaling=function(t,n){var r=n[0],a=n[1],e=n[2],u=n[4],o=n[5],i=n[6],s=n[8],c=n[9],f=n[10];return t[0]=Math.sqrt(r*r+a*a+e*e),t[1]=Math.sqrt(u*u+o*o+i*i),t[2]=Math.sqrt(s*s+c*c+f*f),t},n.getRotation=function(t,n){var r=n[0]+n[5]+n[10],a=0;r>0?(a=2*Math.sqrt(r+1),t[3]=.25*a,t[0]=(n[6]-n[9])/a,t[1]=(n[8]-n[2])/a,t[2]=(n[1]-n[4])/a):n[0]>n[5]&&n[0]>n[10]?(a=2*Math.sqrt(1+n[0]-n[5]-n[10]),t[3]=(n[6]-n[9])/a,t[0]=.25*a,t[1]=(n[1]+n[4])/a,t[2]=(n[8]+n[2])/a):n[5]>n[10]?(a=2*Math.sqrt(1+n[5]-n[0]-n[10]),t[3]=(n[8]-n[2])/a,t[0]=(n[1]+n[4])/a,t[1]=.25*a,t[2]=(n[6]+n[9])/a):(a=2*Math.sqrt(1+n[10]-n[0]-n[5]),t[3]=(n[1]-n[4])/a,t[0]=(n[8]+n[2])/a,t[1]=(n[6]+n[9])/a,t[2]=.25*a);return t},n.fromRotationTranslationScale=function(t,n,r,a){var e=n[0],u=n[1],o=n[2],i=n[3],s=e+e,c=u+u,f=o+o,M=e*s,h=e*c,l=e*f,v=u*c,d=u*f,b=o*f,m=i*s,p=i*c,P=i*f,A=a[0],E=a[1],O=a[2];return t[0]=(1-(v+b))*A,t[1]=(h+P)*A,t[2]=(l-p)*A,t[3]=0,t[4]=(h-P)*E,t[5]=(1-(M+b))*E,t[6]=(d+m)*E,t[7]=0,t[8]=(l+p)*O,t[9]=(d-m)*O,t[10]=(1-(M+v))*O,t[11]=0,t[12]=r[0],t[13]=r[1],t[14]=r[2],t[15]=1,t},n.fromRotationTranslationScaleOrigin=function(t,n,r,a,e){var u=n[0],o=n[1],i=n[2],s=n[3],c=u+u,f=o+o,M=i+i,h=u*c,l=u*f,v=u*M,d=o*f,b=o*M,m=i*M,p=s*c,P=s*f,A=s*M,E=a[0],O=a[1],R=a[2],y=e[0],q=e[1],x=e[2],_=(1-(d+m))*E,Y=(l+A)*E,L=(v-P)*E,S=(l-A)*O,w=(1-(h+m))*O,I=(b+p)*O,N=(v+P)*R,g=(b-p)*R,T=(1-(h+d))*R;return t[0]=_,t[1]=Y,t[2]=L,t[3]=0,t[4]=S,t[5]=w,t[6]=I,t[7]=0,t[8]=N,t[9]=g,t[10]=T,t[11]=0,t[12]=r[0]+y-(_*y+S*q+N*x),t[13]=r[1]+q-(Y*y+w*q+g*x),t[14]=r[2]+x-(L*y+I*q+T*x),t[15]=1,t},n.fromQuat=function(t,n){var r=n[0],a=n[1],e=n[2],u=n[3],o=r+r,i=a+a,s=e+e,c=r*o,f=a*o,M=a*i,h=e*o,l=e*i,v=e*s,d=u*o,b=u*i,m=u*s;return t[0]=1-M-v,t[1]=f+m,t[2]=h-b,t[3]=0,t[4]=f-m,t[5]=1-c-v,t[6]=l+d,t[7]=0,t[8]=h+b,t[9]=l-d,t[10]=1-c-M,t[11]=0,t[12]=0,t[13]=0,t[14]=0,t[15]=1,t},n.frustum=function(t,n,r,a,e,u,o){var i=1/(r-n),s=1/(e-a),c=1/(u-o);return t[0]=2*u*i,t[1]=0,t[2]=0,t[3]=0,t[4]=0,t[5]=2*u*s,t[6]=0,t[7]=0,t[8]=(r+n)*i,t[9]=(e+a)*s,t[10]=(o+u)*c,t[11]=-1,t[12]=0,t[13]=0,t[14]=o*u*2*c,t[15]=0,t},n.perspective=function(t,n,r,a,e){var u=1/Math.tan(n/2),o=void 0;t[0]=u/r,t[1]=0,t[2]=0,t[3]=0,t[4]=0,t[5]=u,t[6]=0,t[7]=0,t[8]=0,t[9]=0,t[11]=-1,t[12]=0,t[13]=0,t[15]=0,null!=e&&e!==1/0?(o=1/(a-e),t[10]=(e+a)*o,t[14]=2*e*a*o):(t[10]=-1,t[14]=-2*a);return t},n.perspectiveFromFieldOfView=function(t,n,r,a){var e=Math.tan(n.upDegrees*Math.PI/180),u=Math.tan(n.downDegrees*Math.PI/180),o=Math.tan(n.leftDegrees*Math.PI/180),i=Math.tan(n.rightDegrees*Math.PI/180),s=2/(o+i),c=2/(e+u);return t[0]=s,t[1]=0,t[2]=0,t[3]=0,t[4]=0,t[5]=c,t[6]=0,t[7]=0,t[8]=-(o-i)*s*.5,t[9]=(e-u)*c*.5,t[10]=a/(r-a),t[11]=-1,t[12]=0,t[13]=0,t[14]=a*r/(r-a),t[15]=0,t},n.ortho=function(t,n,r,a,e,u,o){var i=1/(n-r),s=1/(a-e),c=1/(u-o);return t[0]=-2*i,t[1]=0,t[2]=0,t[3]=0,t[4]=0,t[5]=-2*s,t[6]=0,t[7]=0,t[8]=0,t[9]=0,t[10]=2*c,t[11]=0,t[12]=(n+r)*i,t[13]=(e+a)*s,t[14]=(o+u)*c,t[15]=1,t},n.lookAt=function(t,n,r,u){var o=void 0,i=void 0,s=void 0,c=void 0,f=void 0,M=void 0,h=void 0,l=void 0,v=void 0,d=void 0,b=n[0],m=n[1],p=n[2],P=u[0],A=u[1],E=u[2],O=r[0],R=r[1],y=r[2];if(Math.abs(b-O)<a.EPSILON&&Math.abs(m-R)<a.EPSILON&&Math.abs(p-y)<a.EPSILON)return e(t);h=b-O,l=m-R,v=p-y,d=1/Math.sqrt(h*h+l*l+v*v),o=A*(v*=d)-E*(l*=d),i=E*(h*=d)-P*v,s=P*l-A*h,(d=Math.sqrt(o*o+i*i+s*s))?(o*=d=1/d,i*=d,s*=d):(o=0,i=0,s=0);c=l*s-v*i,f=v*o-h*s,M=h*i-l*o,(d=Math.sqrt(c*c+f*f+M*M))?(c*=d=1/d,f*=d,M*=d):(c=0,f=0,M=0);return t[0]=o,t[1]=c,t[2]=h,t[3]=0,t[4]=i,t[5]=f,t[6]=l,t[7]=0,t[8]=s,t[9]=M,t[10]=v,t[11]=0,t[12]=-(o*b+i*m+s*p),t[13]=-(c*b+f*m+M*p),t[14]=-(h*b+l*m+v*p),t[15]=1,t},n.targetTo=function(t,n,r,a){var e=n[0],u=n[1],o=n[2],i=a[0],s=a[1],c=a[2],f=e-r[0],M=u-r[1],h=o-r[2],l=f*f+M*M+h*h;l>0&&(l=1/Math.sqrt(l),f*=l,M*=l,h*=l);var v=s*h-c*M,d=c*f-i*h,b=i*M-s*f;(l=v*v+d*d+b*b)>0&&(l=1/Math.sqrt(l),v*=l,d*=l,b*=l);return t[0]=v,t[1]=d,t[2]=b,t[3]=0,t[4]=M*b-h*d,t[5]=h*v-f*b,t[6]=f*d-M*v,t[7]=0,t[8]=f,t[9]=M,t[10]=h,t[11]=0,t[12]=e,t[13]=u,t[14]=o,t[15]=1,t},n.str=function(t){return"mat4("+t[0]+", "+t[1]+", "+t[2]+", "+t[3]+", "+t[4]+", "+t[5]+", "+t[6]+", "+t[7]+", "+t[8]+", "+t[9]+", "+t[10]+", "+t[11]+", "+t[12]+", "+t[13]+", "+t[14]+", "+t[15]+")"},n.frob=function(t){return Math.sqrt(Math.pow(t[0],2)+Math.pow(t[1],2)+Math.pow(t[2],2)+Math.pow(t[3],2)+Math.pow(t[4],2)+Math.pow(t[5],2)+Math.pow(t[6],2)+Math.pow(t[7],2)+Math.pow(t[8],2)+Math.pow(t[9],2)+Math.pow(t[10],2)+Math.pow(t[11],2)+Math.pow(t[12],2)+Math.pow(t[13],2)+Math.pow(t[14],2)+Math.pow(t[15],2))},n.add=function(t,n,r){return t[0]=n[0]+r[0],t[1]=n[1]+r[1],t[2]=n[2]+r[2],t[3]=n[3]+r[3],t[4]=n[4]+r[4],t[5]=n[5]+r[5],t[6]=n[6]+r[6],t[7]=n[7]+r[7],t[8]=n[8]+r[8],t[9]=n[9]+r[9],t[10]=n[10]+r[10],t[11]=n[11]+r[11],t[12]=n[12]+r[12],t[13]=n[13]+r[13],t[14]=n[14]+r[14],t[15]=n[15]+r[15],t},n.subtract=i,n.multiplyScalar=function(t,n,r){return t[0]=n[0]*r,t[1]=n[1]*r,t[2]=n[2]*r,t[3]=n[3]*r,t[4]=n[4]*r,t[5]=n[5]*r,t[6]=n[6]*r,t[7]=n[7]*r,t[8]=n[8]*r,t[9]=n[9]*r,t[10]=n[10]*r,t[11]=n[11]*r,t[12]=n[12]*r,t[13]=n[13]*r,t[14]=n[14]*r,t[15]=n[15]*r,t},n.multiplyScalarAndAdd=function(t,n,r,a){return t[0]=n[0]+r[0]*a,t[1]=n[1]+r[1]*a,t[2]=n[2]+r[2]*a,t[3]=n[3]+r[3]*a,t[4]=n[4]+r[4]*a,t[5]=n[5]+r[5]*a,t[6]=n[6]+r[6]*a,t[7]=n[7]+r[7]*a,t[8]=n[8]+r[8]*a,t[9]=n[9]+r[9]*a,t[10]=n[10]+r[10]*a,t[11]=n[11]+r[11]*a,t[12]=n[12]+r[12]*a,t[13]=n[13]+r[13]*a,t[14]=n[14]+r[14]*a,t[15]=n[15]+r[15]*a,t},n.exactEquals=function(t,n){return t[0]===n[0]&&t[1]===n[1]&&t[2]===n[2]&&t[3]===n[3]&&t[4]===n[4]&&t[5]===n[5]&&t[6]===n[6]&&t[7]===n[7]&&t[8]===n[8]&&t[9]===n[9]&&t[10]===n[10]&&t[11]===n[11]&&t[12]===n[12]&&t[13]===n[13]&&t[14]===n[14]&&t[15]===n[15]},n.equals=function(t,n){var r=t[0],e=t[1],u=t[2],o=t[3],i=t[4],s=t[5],c=t[6],f=t[7],M=t[8],h=t[9],l=t[10],v=t[11],d=t[12],b=t[13],m=t[14],p=t[15],P=n[0],A=n[1],E=n[2],O=n[3],R=n[4],y=n[5],q=n[6],x=n[7],_=n[8],Y=n[9],L=n[10],S=n[11],w=n[12],I=n[13],N=n[14],g=n[15];return Math.abs(r-P)<=a.EPSILON*Math.max(1,Math.abs(r),Math.abs(P))&&Math.abs(e-A)<=a.EPSILON*Math.max(1,Math.abs(e),Math.abs(A))&&Math.abs(u-E)<=a.EPSILON*Math.max(1,Math.abs(u),Math.abs(E))&&Math.abs(o-O)<=a.EPSILON*Math.max(1,Math.abs(o),Math.abs(O))&&Math.abs(i-R)<=a.EPSILON*Math.max(1,Math.abs(i),Math.abs(R))&&Math.abs(s-y)<=a.EPSILON*Math.max(1,Math.abs(s),Math.abs(y))&&Math.abs(c-q)<=a.EPSILON*Math.max(1,Math.abs(c),Math.abs(q))&&Math.abs(f-x)<=a.EPSILON*Math.max(1,Math.abs(f),Math.abs(x))&&Math.abs(M-_)<=a.EPSILON*Math.max(1,Math.abs(M),Math.abs(_))&&Math.abs(h-Y)<=a.EPSILON*Math.max(1,Math.abs(h),Math.abs(Y))&&Math.abs(l-L)<=a.EPSILON*Math.max(1,Math.abs(l),Math.abs(L))&&Math.abs(v-S)<=a.EPSILON*Math.max(1,Math.abs(v),Math.abs(S))&&Math.abs(d-w)<=a.EPSILON*Math.max(1,Math.abs(d),Math.abs(w))&&Math.abs(b-I)<=a.EPSILON*Math.max(1,Math.abs(b),Math.abs(I))&&Math.abs(m-N)<=a.EPSILON*Math.max(1,Math.abs(m),Math.abs(N))&&Math.abs(p-g)<=a.EPSILON*Math.max(1,Math.abs(p),Math.abs(g))};var a=function(t){if(t&&t.__esModule)return t;var n={};if(null!=t)for(var r in t)Object.prototype.hasOwnProperty.call(t,r)&&(n[r]=t[r]);return n.default=t,n}(r(0));function e(t){return t[0]=1,t[1]=0,t[2]=0,t[3]=0,t[4]=0,t[5]=1,t[6]=0,t[7]=0,t[8]=0,t[9]=0,t[10]=1,t[11]=0,t[12]=0,t[13]=0,t[14]=0,t[15]=1,t}function u(t,n,r){var a=n[0],e=n[1],u=n[2],o=n[3],i=n[4],s=n[5],c=n[6],f=n[7],M=n[8],h=n[9],l=n[10],v=n[11],d=n[12],b=n[13],m=n[14],p=n[15],P=r[0],A=r[1],E=r[2],O=r[3];return t[0]=P*a+A*i+E*M+O*d,t[1]=P*e+A*s+E*h+O*b,t[2]=P*u+A*c+E*l+O*m,t[3]=P*o+A*f+E*v+O*p,P=r[4],A=r[5],E=r[6],O=r[7],t[4]=P*a+A*i+E*M+O*d,t[5]=P*e+A*s+E*h+O*b,t[6]=P*u+A*c+E*l+O*m,t[7]=P*o+A*f+E*v+O*p,P=r[8],A=r[9],E=r[10],O=r[11],t[8]=P*a+A*i+E*M+O*d,t[9]=P*e+A*s+E*h+O*b,t[10]=P*u+A*c+E*l+O*m,t[11]=P*o+A*f+E*v+O*p,P=r[12],A=r[13],E=r[14],O=r[15],t[12]=P*a+A*i+E*M+O*d,t[13]=P*e+A*s+E*h+O*b,t[14]=P*u+A*c+E*l+O*m,t[15]=P*o+A*f+E*v+O*p,t}function o(t,n,r){var a=n[0],e=n[1],u=n[2],o=n[3],i=a+a,s=e+e,c=u+u,f=a*i,M=a*s,h=a*c,l=e*s,v=e*c,d=u*c,b=o*i,m=o*s,p=o*c;return t[0]=1-(l+d),t[1]=M+p,t[2]=h-m,t[3]=0,t[4]=M-p,t[5]=1-(f+d),t[6]=v+b,t[7]=0,t[8]=h+m,t[9]=v-b,t[10]=1-(f+l),t[11]=0,t[12]=r[0],t[13]=r[1],t[14]=r[2],t[15]=1,t}function i(t,n,r){return t[0]=n[0]-r[0],t[1]=n[1]-r[1],t[2]=n[2]-r[2],t[3]=n[3]-r[3],t[4]=n[4]-r[4],t[5]=n[5]-r[5],t[6]=n[6]-r[6],t[7]=n[7]-r[7],t[8]=n[8]-r[8],t[9]=n[9]-r[9],t[10]=n[10]-r[10],t[11]=n[11]-r[11],t[12]=n[12]-r[12],t[13]=n[13]-r[13],t[14]=n[14]-r[14],t[15]=n[15]-r[15],t}n.mul=u,n.sub=i},function(t,n,r){"use strict";Object.defineProperty(n,"__esModule",{value:!0}),n.sub=n.mul=void 0,n.create=function(){var t=new a.ARRAY_TYPE(9);a.ARRAY_TYPE!=Float32Array&&(t[1]=0,t[2]=0,t[3]=0,t[5]=0,t[6]=0,t[7]=0);return t[0]=1,t[4]=1,t[8]=1,t},n.fromMat4=function(t,n){return t[0]=n[0],t[1]=n[1],t[2]=n[2],t[3]=n[4],t[4]=n[5],t[5]=n[6],t[6]=n[8],t[7]=n[9],t[8]=n[10],t},n.clone=function(t){var n=new a.ARRAY_TYPE(9);return n[0]=t[0],n[1]=t[1],n[2]=t[2],n[3]=t[3],n[4]=t[4],n[5]=t[5],n[6]=t[6],n[7]=t[7],n[8]=t[8],n},n.copy=function(t,n){return t[0]=n[0],t[1]=n[1],t[2]=n[2],t[3]=n[3],t[4]=n[4],t[5]=n[5],t[6]=n[6],t[7]=n[7],t[8]=n[8],t},n.fromValues=function(t,n,r,e,u,o,i,s,c){var f=new a.ARRAY_TYPE(9);return f[0]=t,f[1]=n,f[2]=r,f[3]=e,f[4]=u,f[5]=o,f[6]=i,f[7]=s,f[8]=c,f},n.set=function(t,n,r,a,e,u,o,i,s,c){return t[0]=n,t[1]=r,t[2]=a,t[3]=e,t[4]=u,t[5]=o,t[6]=i,t[7]=s,t[8]=c,t},n.identity=function(t){return t[0]=1,t[1]=0,t[2]=0,t[3]=0,t[4]=1,t[5]=0,t[6]=0,t[7]=0,t[8]=1,t},n.transpose=function(t,n){if(t===n){var r=n[1],a=n[2],e=n[5];t[1]=n[3],t[2]=n[6],t[3]=r,t[5]=n[7],t[6]=a,t[7]=e}else t[0]=n[0],t[1]=n[3],t[2]=n[6],t[3]=n[1],t[4]=n[4],t[5]=n[7],t[6]=n[2],t[7]=n[5],t[8]=n[8];return t},n.invert=function(t,n){var r=n[0],a=n[1],e=n[2],u=n[3],o=n[4],i=n[5],s=n[6],c=n[7],f=n[8],M=f*o-i*c,h=-f*u+i*s,l=c*u-o*s,v=r*M+a*h+e*l;if(!v)return null;return v=1/v,t[0]=M*v,t[1]=(-f*a+e*c)*v,t[2]=(i*a-e*o)*v,t[3]=h*v,t[4]=(f*r-e*s)*v,t[5]=(-i*r+e*u)*v,t[6]=l*v,t[7]=(-c*r+a*s)*v,t[8]=(o*r-a*u)*v,t},n.adjoint=function(t,n){var r=n[0],a=n[1],e=n[2],u=n[3],o=n[4],i=n[5],s=n[6],c=n[7],f=n[8];return t[0]=o*f-i*c,t[1]=e*c-a*f,t[2]=a*i-e*o,t[3]=i*s-u*f,t[4]=r*f-e*s,t[5]=e*u-r*i,t[6]=u*c-o*s,t[7]=a*s-r*c,t[8]=r*o-a*u,t},n.determinant=function(t){var n=t[0],r=t[1],a=t[2],e=t[3],u=t[4],o=t[5],i=t[6],s=t[7],c=t[8];return n*(c*u-o*s)+r*(-c*e+o*i)+a*(s*e-u*i)},n.multiply=e,n.translate=function(t,n,r){var a=n[0],e=n[1],u=n[2],o=n[3],i=n[4],s=n[5],c=n[6],f=n[7],M=n[8],h=r[0],l=r[1];return t[0]=a,t[1]=e,t[2]=u,t[3]=o,t[4]=i,t[5]=s,t[6]=h*a+l*o+c,t[7]=h*e+l*i+f,t[8]=h*u+l*s+M,t},n.rotate=function(t,n,r){var a=n[0],e=n[1],u=n[2],o=n[3],i=n[4],s=n[5],c=n[6],f=n[7],M=n[8],h=Math.sin(r),l=Math.cos(r);return t[0]=l*a+h*o,t[1]=l*e+h*i,t[2]=l*u+h*s,t[3]=l*o-h*a,t[4]=l*i-h*e,t[5]=l*s-h*u,t[6]=c,t[7]=f,t[8]=M,t},n.scale=function(t,n,r){var a=r[0],e=r[1];return t[0]=a*n[0],t[1]=a*n[1],t[2]=a*n[2],t[3]=e*n[3],t[4]=e*n[4],t[5]=e*n[5],t[6]=n[6],t[7]=n[7],t[8]=n[8],t},n.fromTranslation=function(t,n){return t[0]=1,t[1]=0,t[2]=0,t[3]=0,t[4]=1,t[5]=0,t[6]=n[0],t[7]=n[1],t[8]=1,t},n.fromRotation=function(t,n){var r=Math.sin(n),a=Math.cos(n);return t[0]=a,t[1]=r,t[2]=0,t[3]=-r,t[4]=a,t[5]=0,t[6]=0,t[7]=0,t[8]=1,t},n.fromScaling=function(t,n){return t[0]=n[0],t[1]=0,t[2]=0,t[3]=0,t[4]=n[1],t[5]=0,t[6]=0,t[7]=0,t[8]=1,t},n.fromMat2d=function(t,n){return t[0]=n[0],t[1]=n[1],t[2]=0,t[3]=n[2],t[4]=n[3],t[5]=0,t[6]=n[4],t[7]=n[5],t[8]=1,t},n.fromQuat=function(t,n){var r=n[0],a=n[1],e=n[2],u=n[3],o=r+r,i=a+a,s=e+e,c=r*o,f=a*o,M=a*i,h=e*o,l=e*i,v=e*s,d=u*o,b=u*i,m=u*s;return t[0]=1-M-v,t[3]=f-m,t[6]=h+b,t[1]=f+m,t[4]=1-c-v,t[7]=l-d,t[2]=h-b,t[5]=l+d,t[8]=1-c-M,t},n.normalFromMat4=function(t,n){var r=n[0],a=n[1],e=n[2],u=n[3],o=n[4],i=n[5],s=n[6],c=n[7],f=n[8],M=n[9],h=n[10],l=n[11],v=n[12],d=n[13],b=n[14],m=n[15],p=r*i-a*o,P=r*s-e*o,A=r*c-u*o,E=a*s-e*i,O=a*c-u*i,R=e*c-u*s,y=f*d-M*v,q=f*b-h*v,x=f*m-l*v,_=M*b-h*d,Y=M*m-l*d,L=h*m-l*b,S=p*L-P*Y+A*_+E*x-O*q+R*y;if(!S)return null;return S=1/S,t[0]=(i*L-s*Y+c*_)*S,t[1]=(s*x-o*L-c*q)*S,t[2]=(o*Y-i*x+c*y)*S,t[3]=(e*Y-a*L-u*_)*S,t[4]=(r*L-e*x+u*q)*S,t[5]=(a*x-r*Y-u*y)*S,t[6]=(d*R-b*O+m*E)*S,t[7]=(b*A-v*R-m*P)*S,t[8]=(v*O-d*A+m*p)*S,t},n.projection=function(t,n,r){return t[0]=2/n,t[1]=0,t[2]=0,t[3]=0,t[4]=-2/r,t[5]=0,t[6]=-1,t[7]=1,t[8]=1,t},n.str=function(t){return"mat3("+t[0]+", "+t[1]+", "+t[2]+", "+t[3]+", "+t[4]+", "+t[5]+", "+t[6]+", "+t[7]+", "+t[8]+")"},n.frob=function(t){return Math.sqrt(Math.pow(t[0],2)+Math.pow(t[1],2)+Math.pow(t[2],2)+Math.pow(t[3],2)+Math.pow(t[4],2)+Math.pow(t[5],2)+Math.pow(t[6],2)+Math.pow(t[7],2)+Math.pow(t[8],2))},n.add=function(t,n,r){return t[0]=n[0]+r[0],t[1]=n[1]+r[1],t[2]=n[2]+r[2],t[3]=n[3]+r[3],t[4]=n[4]+r[4],t[5]=n[5]+r[5],t[6]=n[6]+r[6],t[7]=n[7]+r[7],t[8]=n[8]+r[8],t},n.subtract=u,n.multiplyScalar=function(t,n,r){return t[0]=n[0]*r,t[1]=n[1]*r,t[2]=n[2]*r,t[3]=n[3]*r,t[4]=n[4]*r,t[5]=n[5]*r,t[6]=n[6]*r,t[7]=n[7]*r,t[8]=n[8]*r,t},n.multiplyScalarAndAdd=function(t,n,r,a){return t[0]=n[0]+r[0]*a,t[1]=n[1]+r[1]*a,t[2]=n[2]+r[2]*a,t[3]=n[3]+r[3]*a,t[4]=n[4]+r[4]*a,t[5]=n[5]+r[5]*a,t[6]=n[6]+r[6]*a,t[7]=n[7]+r[7]*a,t[8]=n[8]+r[8]*a,t},n.exactEquals=function(t,n){return t[0]===n[0]&&t[1]===n[1]&&t[2]===n[2]&&t[3]===n[3]&&t[4]===n[4]&&t[5]===n[5]&&t[6]===n[6]&&t[7]===n[7]&&t[8]===n[8]},n.equals=function(t,n){var r=t[0],e=t[1],u=t[2],o=t[3],i=t[4],s=t[5],c=t[6],f=t[7],M=t[8],h=n[0],l=n[1],v=n[2],d=n[3],b=n[4],m=n[5],p=n[6],P=n[7],A=n[8];return Math.abs(r-h)<=a.EPSILON*Math.max(1,Math.abs(r),Math.abs(h))&&Math.abs(e-l)<=a.EPSILON*Math.max(1,Math.abs(e),Math.abs(l))&&Math.abs(u-v)<=a.EPSILON*Math.max(1,Math.abs(u),Math.abs(v))&&Math.abs(o-d)<=a.EPSILON*Math.max(1,Math.abs(o),Math.abs(d))&&Math.abs(i-b)<=a.EPSILON*Math.max(1,Math.abs(i),Math.abs(b))&&Math.abs(s-m)<=a.EPSILON*Math.max(1,Math.abs(s),Math.abs(m))&&Math.abs(c-p)<=a.EPSILON*Math.max(1,Math.abs(c),Math.abs(p))&&Math.abs(f-P)<=a.EPSILON*Math.max(1,Math.abs(f),Math.abs(P))&&Math.abs(M-A)<=a.EPSILON*Math.max(1,Math.abs(M),Math.abs(A))};var a=function(t){if(t&&t.__esModule)return t;var n={};if(null!=t)for(var r in t)Object.prototype.hasOwnProperty.call(t,r)&&(n[r]=t[r]);return n.default=t,n}(r(0));function e(t,n,r){var a=n[0],e=n[1],u=n[2],o=n[3],i=n[4],s=n[5],c=n[6],f=n[7],M=n[8],h=r[0],l=r[1],v=r[2],d=r[3],b=r[4],m=r[5],p=r[6],P=r[7],A=r[8];return t[0]=h*a+l*o+v*c,t[1]=h*e+l*i+v*f,t[2]=h*u+l*s+v*M,t[3]=d*a+b*o+m*c,t[4]=d*e+b*i+m*f,t[5]=d*u+b*s+m*M,t[6]=p*a+P*o+A*c,t[7]=p*e+P*i+A*f,t[8]=p*u+P*s+A*M,t}function u(t,n,r){return t[0]=n[0]-r[0],t[1]=n[1]-r[1],t[2]=n[2]-r[2],t[3]=n[3]-r[3],t[4]=n[4]-r[4],t[5]=n[5]-r[5],t[6]=n[6]-r[6],t[7]=n[7]-r[7],t[8]=n[8]-r[8],t}n.mul=e,n.sub=u},function(t,n,r){"use strict";Object.defineProperty(n,"__esModule",{value:!0}),n.forEach=n.sqrLen=n.sqrDist=n.dist=n.div=n.mul=n.sub=n.len=void 0,n.create=e,n.clone=function(t){var n=new a.ARRAY_TYPE(2);return n[0]=t[0],n[1]=t[1],n},n.fromValues=function(t,n){var r=new a.ARRAY_TYPE(2);return r[0]=t,r[1]=n,r},n.copy=function(t,n){return t[0]=n[0],t[1]=n[1],t},n.set=function(t,n,r){return t[0]=n,t[1]=r,t},n.add=function(t,n,r){return t[0]=n[0]+r[0],t[1]=n[1]+r[1],t},n.subtract=u,n.multiply=o,n.divide=i,n.ceil=function(t,n){return t[0]=Math.ceil(n[0]),t[1]=Math.ceil(n[1]),t},n.floor=function(t,n){return t[0]=Math.floor(n[0]),t[1]=Math.floor(n[1]),t},n.min=function(t,n,r){return t[0]=Math.min(n[0],r[0]),t[1]=Math.min(n[1],r[1]),t},n.max=function(t,n,r){return t[0]=Math.max(n[0],r[0]),t[1]=Math.max(n[1],r[1]),t},n.round=function(t,n){return t[0]=Math.round(n[0]),t[1]=Math.round(n[1]),t},n.scale=function(t,n,r){return t[0]=n[0]*r,t[1]=n[1]*r,t},n.scaleAndAdd=function(t,n,r,a){return t[0]=n[0]+r[0]*a,t[1]=n[1]+r[1]*a,t},n.distance=s,n.squaredDistance=c,n.length=f,n.squaredLength=M,n.negate=function(t,n){return t[0]=-n[0],t[1]=-n[1],t},n.inverse=function(t,n){return t[0]=1/n[0],t[1]=1/n[1],t},n.normalize=function(t,n){var r=n[0],a=n[1],e=r*r+a*a;e>0&&(e=1/Math.sqrt(e),t[0]=n[0]*e,t[1]=n[1]*e);return t},n.dot=function(t,n){return t[0]*n[0]+t[1]*n[1]},n.cross=function(t,n,r){var a=n[0]*r[1]-n[1]*r[0];return t[0]=t[1]=0,t[2]=a,t},n.lerp=function(t,n,r,a){var e=n[0],u=n[1];return t[0]=e+a*(r[0]-e),t[1]=u+a*(r[1]-u),t},n.random=function(t,n){n=n||1;var r=2*a.RANDOM()*Math.PI;return t[0]=Math.cos(r)*n,t[1]=Math.sin(r)*n,t},n.transformMat2=function(t,n,r){var a=n[0],e=n[1];return t[0]=r[0]*a+r[2]*e,t[1]=r[1]*a+r[3]*e,t},n.transformMat2d=function(t,n,r){var a=n[0],e=n[1];return t[0]=r[0]*a+r[2]*e+r[4],t[1]=r[1]*a+r[3]*e+r[5],t},n.transformMat3=function(t,n,r){var a=n[0],e=n[1];return t[0]=r[0]*a+r[3]*e+r[6],t[1]=r[1]*a+r[4]*e+r[7],t},n.transformMat4=function(t,n,r){var a=n[0],e=n[1];return t[0]=r[0]*a+r[4]*e+r[12],t[1]=r[1]*a+r[5]*e+r[13],t},n.rotate=function(t,n,r,a){var e=n[0]-r[0],u=n[1]-r[1],o=Math.sin(a),i=Math.cos(a);return t[0]=e*i-u*o+r[0],t[1]=e*o+u*i+r[1],t},n.angle=function(t,n){var r=t[0],a=t[1],e=n[0],u=n[1],o=r*r+a*a;o>0&&(o=1/Math.sqrt(o));var i=e*e+u*u;i>0&&(i=1/Math.sqrt(i));var s=(r*e+a*u)*o*i;return s>1?0:s<-1?Math.PI:Math.acos(s)},n.str=function(t){return"vec2("+t[0]+", "+t[1]+")"},n.exactEquals=function(t,n){return t[0]===n[0]&&t[1]===n[1]},n.equals=function(t,n){var r=t[0],e=t[1],u=n[0],o=n[1];return Math.abs(r-u)<=a.EPSILON*Math.max(1,Math.abs(r),Math.abs(u))&&Math.abs(e-o)<=a.EPSILON*Math.max(1,Math.abs(e),Math.abs(o))};var a=function(t){if(t&&t.__esModule)return t;var n={};if(null!=t)for(var r in t)Object.prototype.hasOwnProperty.call(t,r)&&(n[r]=t[r]);return n.default=t,n}(r(0));function e(){var t=new a.ARRAY_TYPE(2);return a.ARRAY_TYPE!=Float32Array&&(t[0]=0,t[1]=0),t}function u(t,n,r){return t[0]=n[0]-r[0],t[1]=n[1]-r[1],t}function o(t,n,r){return t[0]=n[0]*r[0],t[1]=n[1]*r[1],t}function i(t,n,r){return t[0]=n[0]/r[0],t[1]=n[1]/r[1],t}function s(t,n){var r=n[0]-t[0],a=n[1]-t[1];return Math.sqrt(r*r+a*a)}function c(t,n){var r=n[0]-t[0],a=n[1]-t[1];return r*r+a*a}function f(t){var n=t[0],r=t[1];return Math.sqrt(n*n+r*r)}function M(t){var n=t[0],r=t[1];return n*n+r*r}n.len=f,n.sub=u,n.mul=o,n.div=i,n.dist=s,n.sqrDist=c,n.sqrLen=M,n.forEach=function(){var t=e();return function(n,r,a,e,u,o){var i=void 0,s=void 0;for(r||(r=2),a||(a=0),s=e?Math.min(e*r+a,n.length):n.length,i=a;i<s;i+=r)t[0]=n[i],t[1]=n[i+1],u(t,t,o),n[i]=t[0],n[i+1]=t[1];return n}}()},function(t,n,r){"use strict";Object.defineProperty(n,"__esModule",{value:!0}),n.sqrLen=n.squaredLength=n.len=n.length=n.dot=n.mul=n.setReal=n.getReal=void 0,n.create=function(){var t=new a.ARRAY_TYPE(8);a.ARRAY_TYPE!=Float32Array&&(t[0]=0,t[1]=0,t[2]=0,t[4]=0,t[5]=0,t[6]=0,t[7]=0);return t[3]=1,t},n.clone=function(t){var n=new a.ARRAY_TYPE(8);return n[0]=t[0],n[1]=t[1],n[2]=t[2],n[3]=t[3],n[4]=t[4],n[5]=t[5],n[6]=t[6],n[7]=t[7],n},n.fromValues=function(t,n,r,e,u,o,i,s){var c=new a.ARRAY_TYPE(8);return c[0]=t,c[1]=n,c[2]=r,c[3]=e,c[4]=u,c[5]=o,c[6]=i,c[7]=s,c},n.fromRotationTranslationValues=function(t,n,r,e,u,o,i){var s=new a.ARRAY_TYPE(8);s[0]=t,s[1]=n,s[2]=r,s[3]=e;var c=.5*u,f=.5*o,M=.5*i;return s[4]=c*e+f*r-M*n,s[5]=f*e+M*t-c*r,s[6]=M*e+c*n-f*t,s[7]=-c*t-f*n-M*r,s},n.fromRotationTranslation=i,n.fromTranslation=function(t,n){return t[0]=0,t[1]=0,t[2]=0,t[3]=1,t[4]=.5*n[0],t[5]=.5*n[1],t[6]=.5*n[2],t[7]=0,t},n.fromRotation=function(t,n){return t[0]=n[0],t[1]=n[1],t[2]=n[2],t[3]=n[3],t[4]=0,t[5]=0,t[6]=0,t[7]=0,t},n.fromMat4=function(t,n){var r=e.create();u.getRotation(r,n);var o=new a.ARRAY_TYPE(3);return u.getTranslation(o,n),i(t,r,o),t},n.copy=s,n.identity=function(t){return t[0]=0,t[1]=0,t[2]=0,t[3]=1,t[4]=0,t[5]=0,t[6]=0,t[7]=0,t},n.set=function(t,n,r,a,e,u,o,i,s){return t[0]=n,t[1]=r,t[2]=a,t[3]=e,t[4]=u,t[5]=o,t[6]=i,t[7]=s,t},n.getDual=function(t,n){return t[0]=n[4],t[1]=n[5],t[2]=n[6],t[3]=n[7],t},n.setDual=function(t,n){return t[4]=n[0],t[5]=n[1],t[6]=n[2],t[7]=n[3],t},n.getTranslation=function(t,n){var r=n[4],a=n[5],e=n[6],u=n[7],o=-n[0],i=-n[1],s=-n[2],c=n[3];return t[0]=2*(r*c+u*o+a*s-e*i),t[1]=2*(a*c+u*i+e*o-r*s),t[2]=2*(e*c+u*s+r*i-a*o),t},n.translate=function(t,n,r){var a=n[0],e=n[1],u=n[2],o=n[3],i=.5*r[0],s=.5*r[1],c=.5*r[2],f=n[4],M=n[5],h=n[6],l=n[7];return t[0]=a,t[1]=e,t[2]=u,t[3]=o,t[4]=o*i+e*c-u*s+f,t[5]=o*s+u*i-a*c+M,t[6]=o*c+a*s-e*i+h,t[7]=-a*i-e*s-u*c+l,t},n.rotateX=function(t,n,r){var a=-n[0],u=-n[1],o=-n[2],i=n[3],s=n[4],c=n[5],f=n[6],M=n[7],h=s*i+M*a+c*o-f*u,l=c*i+M*u+f*a-s*o,v=f*i+M*o+s*u-c*a,d=M*i-s*a-c*u-f*o;return e.rotateX(t,n,r),a=t[0],u=t[1],o=t[2],i=t[3],t[4]=h*i+d*a+l*o-v*u,t[5]=l*i+d*u+v*a-h*o,t[6]=v*i+d*o+h*u-l*a,t[7]=d*i-h*a-l*u-v*o,t},n.rotateY=function(t,n,r){var a=-n[0],u=-n[1],o=-n[2],i=n[3],s=n[4],c=n[5],f=n[6],M=n[7],h=s*i+M*a+c*o-f*u,l=c*i+M*u+f*a-s*o,v=f*i+M*o+s*u-c*a,d=M*i-s*a-c*u-f*o;return e.rotateY(t,n,r),a=t[0],u=t[1],o=t[2],i=t[3],t[4]=h*i+d*a+l*o-v*u,t[5]=l*i+d*u+v*a-h*o,t[6]=v*i+d*o+h*u-l*a,t[7]=d*i-h*a-l*u-v*o,t},n.rotateZ=function(t,n,r){var a=-n[0],u=-n[1],o=-n[2],i=n[3],s=n[4],c=n[5],f=n[6],M=n[7],h=s*i+M*a+c*o-f*u,l=c*i+M*u+f*a-s*o,v=f*i+M*o+s*u-c*a,d=M*i-s*a-c*u-f*o;return e.rotateZ(t,n,r),a=t[0],u=t[1],o=t[2],i=t[3],t[4]=h*i+d*a+l*o-v*u,t[5]=l*i+d*u+v*a-h*o,t[6]=v*i+d*o+h*u-l*a,t[7]=d*i-h*a-l*u-v*o,t},n.rotateByQuatAppend=function(t,n,r){var a=r[0],e=r[1],u=r[2],o=r[3],i=n[0],s=n[1],c=n[2],f=n[3];return t[0]=i*o+f*a+s*u-c*e,t[1]=s*o+f*e+c*a-i*u,t[2]=c*o+f*u+i*e-s*a,t[3]=f*o-i*a-s*e-c*u,i=n[4],s=n[5],c=n[6],f=n[7],t[4]=i*o+f*a+s*u-c*e,t[5]=s*o+f*e+c*a-i*u,t[6]=c*o+f*u+i*e-s*a,t[7]=f*o-i*a-s*e-c*u,t},n.rotateByQuatPrepend=function(t,n,r){var a=n[0],e=n[1],u=n[2],o=n[3],i=r[0],s=r[1],c=r[2],f=r[3];return t[0]=a*f+o*i+e*c-u*s,t[1]=e*f+o*s+u*i-a*c,t[2]=u*f+o*c+a*s-e*i,t[3]=o*f-a*i-e*s-u*c,i=r[4],s=r[5],c=r[6],f=r[7],t[4]=a*f+o*i+e*c-u*s,t[5]=e*f+o*s+u*i-a*c,t[6]=u*f+o*c+a*s-e*i,t[7]=o*f-a*i-e*s-u*c,t},n.rotateAroundAxis=function(t,n,r,e){if(Math.abs(e)<a.EPSILON)return s(t,n);var u=Math.sqrt(r[0]*r[0]+r[1]*r[1]+r[2]*r[2]);e*=.5;var o=Math.sin(e),i=o*r[0]/u,c=o*r[1]/u,f=o*r[2]/u,M=Math.cos(e),h=n[0],l=n[1],v=n[2],d=n[3];t[0]=h*M+d*i+l*f-v*c,t[1]=l*M+d*c+v*i-h*f,t[2]=v*M+d*f+h*c-l*i,t[3]=d*M-h*i-l*c-v*f;var b=n[4],m=n[5],p=n[6],P=n[7];return t[4]=b*M+P*i+m*f-p*c,t[5]=m*M+P*c+p*i-b*f,t[6]=p*M+P*f+b*c-m*i,t[7]=P*M-b*i-m*c-p*f,t},n.add=function(t,n,r){return t[0]=n[0]+r[0],t[1]=n[1]+r[1],t[2]=n[2]+r[2],t[3]=n[3]+r[3],t[4]=n[4]+r[4],t[5]=n[5]+r[5],t[6]=n[6]+r[6],t[7]=n[7]+r[7],t},n.multiply=c,n.scale=function(t,n,r){return t[0]=n[0]*r,t[1]=n[1]*r,t[2]=n[2]*r,t[3]=n[3]*r,t[4]=n[4]*r,t[5]=n[5]*r,t[6]=n[6]*r,t[7]=n[7]*r,t},n.lerp=function(t,n,r,a){var e=1-a;f(n,r)<0&&(a=-a);return t[0]=n[0]*e+r[0]*a,t[1]=n[1]*e+r[1]*a,t[2]=n[2]*e+r[2]*a,t[3]=n[3]*e+r[3]*a,t[4]=n[4]*e+r[4]*a,t[5]=n[5]*e+r[5]*a,t[6]=n[6]*e+r[6]*a,t[7]=n[7]*e+r[7]*a,t},n.invert=function(t,n){var r=h(n);return t[0]=-n[0]/r,t[1]=-n[1]/r,t[2]=-n[2]/r,t[3]=n[3]/r,t[4]=-n[4]/r,t[5]=-n[5]/r,t[6]=-n[6]/r,t[7]=n[7]/r,t},n.conjugate=function(t,n){return t[0]=-n[0],t[1]=-n[1],t[2]=-n[2],t[3]=n[3],t[4]=-n[4],t[5]=-n[5],t[6]=-n[6],t[7]=n[7],t},n.normalize=function(t,n){var r=h(n);if(r>0){r=Math.sqrt(r);var a=n[0]/r,e=n[1]/r,u=n[2]/r,o=n[3]/r,i=n[4],s=n[5],c=n[6],f=n[7],M=a*i+e*s+u*c+o*f;t[0]=a,t[1]=e,t[2]=u,t[3]=o,t[4]=(i-a*M)/r,t[5]=(s-e*M)/r,t[6]=(c-u*M)/r,t[7]=(f-o*M)/r}return t},n.str=function(t){return"quat2("+t[0]+", "+t[1]+", "+t[2]+", "+t[3]+", "+t[4]+", "+t[5]+", "+t[6]+", "+t[7]+")"},n.exactEquals=function(t,n){return t[0]===n[0]&&t[1]===n[1]&&t[2]===n[2]&&t[3]===n[3]&&t[4]===n[4]&&t[5]===n[5]&&t[6]===n[6]&&t[7]===n[7]},n.equals=function(t,n){var r=t[0],e=t[1],u=t[2],o=t[3],i=t[4],s=t[5],c=t[6],f=t[7],M=n[0],h=n[1],l=n[2],v=n[3],d=n[4],b=n[5],m=n[6],p=n[7];return Math.abs(r-M)<=a.EPSILON*Math.max(1,Math.abs(r),Math.abs(M))&&Math.abs(e-h)<=a.EPSILON*Math.max(1,Math.abs(e),Math.abs(h))&&Math.abs(u-l)<=a.EPSILON*Math.max(1,Math.abs(u),Math.abs(l))&&Math.abs(o-v)<=a.EPSILON*Math.max(1,Math.abs(o),Math.abs(v))&&Math.abs(i-d)<=a.EPSILON*Math.max(1,Math.abs(i),Math.abs(d))&&Math.abs(s-b)<=a.EPSILON*Math.max(1,Math.abs(s),Math.abs(b))&&Math.abs(c-m)<=a.EPSILON*Math.max(1,Math.abs(c),Math.abs(m))&&Math.abs(f-p)<=a.EPSILON*Math.max(1,Math.abs(f),Math.abs(p))};var a=o(r(0)),e=o(r(3)),u=o(r(4));function o(t){if(t&&t.__esModule)return t;var n={};if(null!=t)for(var r in t)Object.prototype.hasOwnProperty.call(t,r)&&(n[r]=t[r]);return n.default=t,n}function i(t,n,r){var a=.5*r[0],e=.5*r[1],u=.5*r[2],o=n[0],i=n[1],s=n[2],c=n[3];return t[0]=o,t[1]=i,t[2]=s,t[3]=c,t[4]=a*c+e*s-u*i,t[5]=e*c+u*o-a*s,t[6]=u*c+a*i-e*o,t[7]=-a*o-e*i-u*s,t}function s(t,n){return t[0]=n[0],t[1]=n[1],t[2]=n[2],t[3]=n[3],t[4]=n[4],t[5]=n[5],t[6]=n[6],t[7]=n[7],t}n.getReal=e.copy;n.setReal=e.copy;function c(t,n,r){var a=n[0],e=n[1],u=n[2],o=n[3],i=r[4],s=r[5],c=r[6],f=r[7],M=n[4],h=n[5],l=n[6],v=n[7],d=r[0],b=r[1],m=r[2],p=r[3];return t[0]=a*p+o*d+e*m-u*b,t[1]=e*p+o*b+u*d-a*m,t[2]=u*p+o*m+a*b-e*d,t[3]=o*p-a*d-e*b-u*m,t[4]=a*f+o*i+e*c-u*s+M*p+v*d+h*m-l*b,t[5]=e*f+o*s+u*i-a*c+h*p+v*b+l*d-M*m,t[6]=u*f+o*c+a*s-e*i+l*p+v*m+M*b-h*d,t[7]=o*f-a*i-e*s-u*c+v*p-M*d-h*b-l*m,t}n.mul=c;var f=n.dot=e.dot;var M=n.length=e.length,h=(n.len=M,n.squaredLength=e.squaredLength);n.sqrLen=h},function(t,n,r){"use strict";Object.defineProperty(n,"__esModule",{value:!0}),n.sub=n.mul=void 0,n.create=function(){var t=new a.ARRAY_TYPE(6);a.ARRAY_TYPE!=Float32Array&&(t[1]=0,t[2]=0,t[4]=0,t[5]=0);return t[0]=1,t[3]=1,t},n.clone=function(t){var n=new a.ARRAY_TYPE(6);return n[0]=t[0],n[1]=t[1],n[2]=t[2],n[3]=t[3],n[4]=t[4],n[5]=t[5],n},n.copy=function(t,n){return t[0]=n[0],t[1]=n[1],t[2]=n[2],t[3]=n[3],t[4]=n[4],t[5]=n[5],t},n.identity=function(t){return t[0]=1,t[1]=0,t[2]=0,t[3]=1,t[4]=0,t[5]=0,t},n.fromValues=function(t,n,r,e,u,o){var i=new a.ARRAY_TYPE(6);return i[0]=t,i[1]=n,i[2]=r,i[3]=e,i[4]=u,i[5]=o,i},n.set=function(t,n,r,a,e,u,o){return t[0]=n,t[1]=r,t[2]=a,t[3]=e,t[4]=u,t[5]=o,t},n.invert=function(t,n){var r=n[0],a=n[1],e=n[2],u=n[3],o=n[4],i=n[5],s=r*u-a*e;if(!s)return null;return s=1/s,t[0]=u*s,t[1]=-a*s,t[2]=-e*s,t[3]=r*s,t[4]=(e*i-u*o)*s,t[5]=(a*o-r*i)*s,t},n.determinant=function(t){return t[0]*t[3]-t[1]*t[2]},n.multiply=e,n.rotate=function(t,n,r){var a=n[0],e=n[1],u=n[2],o=n[3],i=n[4],s=n[5],c=Math.sin(r),f=Math.cos(r);return t[0]=a*f+u*c,t[1]=e*f+o*c,t[2]=a*-c+u*f,t[3]=e*-c+o*f,t[4]=i,t[5]=s,t},n.scale=function(t,n,r){var a=n[0],e=n[1],u=n[2],o=n[3],i=n[4],s=n[5],c=r[0],f=r[1];return t[0]=a*c,t[1]=e*c,t[2]=u*f,t[3]=o*f,t[4]=i,t[5]=s,t},n.translate=function(t,n,r){var a=n[0],e=n[1],u=n[2],o=n[3],i=n[4],s=n[5],c=r[0],f=r[1];return t[0]=a,t[1]=e,t[2]=u,t[3]=o,t[4]=a*c+u*f+i,t[5]=e*c+o*f+s,t},n.fromRotation=function(t,n){var r=Math.sin(n),a=Math.cos(n);return t[0]=a,t[1]=r,t[2]=-r,t[3]=a,t[4]=0,t[5]=0,t},n.fromScaling=function(t,n){return t[0]=n[0],t[1]=0,t[2]=0,t[3]=n[1],t[4]=0,t[5]=0,t},n.fromTranslation=function(t,n){return t[0]=1,t[1]=0,t[2]=0,t[3]=1,t[4]=n[0],t[5]=n[1],t},n.str=function(t){return"mat2d("+t[0]+", "+t[1]+", "+t[2]+", "+t[3]+", "+t[4]+", "+t[5]+")"},n.frob=function(t){return Math.sqrt(Math.pow(t[0],2)+Math.pow(t[1],2)+Math.pow(t[2],2)+Math.pow(t[3],2)+Math.pow(t[4],2)+Math.pow(t[5],2)+1)},n.add=function(t,n,r){return t[0]=n[0]+r[0],t[1]=n[1]+r[1],t[2]=n[2]+r[2],t[3]=n[3]+r[3],t[4]=n[4]+r[4],t[5]=n[5]+r[5],t},n.subtract=u,n.multiplyScalar=function(t,n,r){return t[0]=n[0]*r,t[1]=n[1]*r,t[2]=n[2]*r,t[3]=n[3]*r,t[4]=n[4]*r,t[5]=n[5]*r,t},n.multiplyScalarAndAdd=function(t,n,r,a){return t[0]=n[0]+r[0]*a,t[1]=n[1]+r[1]*a,t[2]=n[2]+r[2]*a,t[3]=n[3]+r[3]*a,t[4]=n[4]+r[4]*a,t[5]=n[5]+r[5]*a,t},n.exactEquals=function(t,n){return t[0]===n[0]&&t[1]===n[1]&&t[2]===n[2]&&t[3]===n[3]&&t[4]===n[4]&&t[5]===n[5]},n.equals=function(t,n){var r=t[0],e=t[1],u=t[2],o=t[3],i=t[4],s=t[5],c=n[0],f=n[1],M=n[2],h=n[3],l=n[4],v=n[5];return Math.abs(r-c)<=a.EPSILON*Math.max(1,Math.abs(r),Math.abs(c))&&Math.abs(e-f)<=a.EPSILON*Math.max(1,Math.abs(e),Math.abs(f))&&Math.abs(u-M)<=a.EPSILON*Math.max(1,Math.abs(u),Math.abs(M))&&Math.abs(o-h)<=a.EPSILON*Math.max(1,Math.abs(o),Math.abs(h))&&Math.abs(i-l)<=a.EPSILON*Math.max(1,Math.abs(i),Math.abs(l))&&Math.abs(s-v)<=a.EPSILON*Math.max(1,Math.abs(s),Math.abs(v))};var a=function(t){if(t&&t.__esModule)return t;var n={};if(null!=t)for(var r in t)Object.prototype.hasOwnProperty.call(t,r)&&(n[r]=t[r]);return n.default=t,n}(r(0));function e(t,n,r){var a=n[0],e=n[1],u=n[2],o=n[3],i=n[4],s=n[5],c=r[0],f=r[1],M=r[2],h=r[3],l=r[4],v=r[5];return t[0]=a*c+u*f,t[1]=e*c+o*f,t[2]=a*M+u*h,t[3]=e*M+o*h,t[4]=a*l+u*v+i,t[5]=e*l+o*v+s,t}function u(t,n,r){return t[0]=n[0]-r[0],t[1]=n[1]-r[1],t[2]=n[2]-r[2],t[3]=n[3]-r[3],t[4]=n[4]-r[4],t[5]=n[5]-r[5],t}n.mul=e,n.sub=u},function(t,n,r){"use strict";Object.defineProperty(n,"__esModule",{value:!0}),n.sub=n.mul=void 0,n.create=function(){var t=new a.ARRAY_TYPE(4);a.ARRAY_TYPE!=Float32Array&&(t[1]=0,t[2]=0);return t[0]=1,t[3]=1,t},n.clone=function(t){var n=new a.ARRAY_TYPE(4);return n[0]=t[0],n[1]=t[1],n[2]=t[2],n[3]=t[3],n},n.copy=function(t,n){return t[0]=n[0],t[1]=n[1],t[2]=n[2],t[3]=n[3],t},n.identity=function(t){return t[0]=1,t[1]=0,t[2]=0,t[3]=1,t},n.fromValues=function(t,n,r,e){var u=new a.ARRAY_TYPE(4);return u[0]=t,u[1]=n,u[2]=r,u[3]=e,u},n.set=function(t,n,r,a,e){return t[0]=n,t[1]=r,t[2]=a,t[3]=e,t},n.transpose=function(t,n){if(t===n){var r=n[1];t[1]=n[2],t[2]=r}else t[0]=n[0],t[1]=n[2],t[2]=n[1],t[3]=n[3];return t},n.invert=function(t,n){var r=n[0],a=n[1],e=n[2],u=n[3],o=r*u-e*a;if(!o)return null;return o=1/o,t[0]=u*o,t[1]=-a*o,t[2]=-e*o,t[3]=r*o,t},n.adjoint=function(t,n){var r=n[0];return t[0]=n[3],t[1]=-n[1],t[2]=-n[2],t[3]=r,t},n.determinant=function(t){return t[0]*t[3]-t[2]*t[1]},n.multiply=e,n.rotate=function(t,n,r){var a=n[0],e=n[1],u=n[2],o=n[3],i=Math.sin(r),s=Math.cos(r);return t[0]=a*s+u*i,t[1]=e*s+o*i,t[2]=a*-i+u*s,t[3]=e*-i+o*s,t},n.scale=function(t,n,r){var a=n[0],e=n[1],u=n[2],o=n[3],i=r[0],s=r[1];return t[0]=a*i,t[1]=e*i,t[2]=u*s,t[3]=o*s,t},n.fromRotation=function(t,n){var r=Math.sin(n),a=Math.cos(n);return t[0]=a,t[1]=r,t[2]=-r,t[3]=a,t},n.fromScaling=function(t,n){return t[0]=n[0],t[1]=0,t[2]=0,t[3]=n[1],t},n.str=function(t){return"mat2("+t[0]+", "+t[1]+", "+t[2]+", "+t[3]+")"},n.frob=function(t){return Math.sqrt(Math.pow(t[0],2)+Math.pow(t[1],2)+Math.pow(t[2],2)+Math.pow(t[3],2))},n.LDU=function(t,n,r,a){return t[2]=a[2]/a[0],r[0]=a[0],r[1]=a[1],r[3]=a[3]-t[2]*r[1],[t,n,r]},n.add=function(t,n,r){return t[0]=n[0]+r[0],t[1]=n[1]+r[1],t[2]=n[2]+r[2],t[3]=n[3]+r[3],t},n.subtract=u,n.exactEquals=function(t,n){return t[0]===n[0]&&t[1]===n[1]&&t[2]===n[2]&&t[3]===n[3]},n.equals=function(t,n){var r=t[0],e=t[1],u=t[2],o=t[3],i=n[0],s=n[1],c=n[2],f=n[3];return Math.abs(r-i)<=a.EPSILON*Math.max(1,Math.abs(r),Math.abs(i))&&Math.abs(e-s)<=a.EPSILON*Math.max(1,Math.abs(e),Math.abs(s))&&Math.abs(u-c)<=a.EPSILON*Math.max(1,Math.abs(u),Math.abs(c))&&Math.abs(o-f)<=a.EPSILON*Math.max(1,Math.abs(o),Math.abs(f))},n.multiplyScalar=function(t,n,r){return t[0]=n[0]*r,t[1]=n[1]*r,t[2]=n[2]*r,t[3]=n[3]*r,t},n.multiplyScalarAndAdd=function(t,n,r,a){return t[0]=n[0]+r[0]*a,t[1]=n[1]+r[1]*a,t[2]=n[2]+r[2]*a,t[3]=n[3]+r[3]*a,t};var a=function(t){if(t&&t.__esModule)return t;var n={};if(null!=t)for(var r in t)Object.prototype.hasOwnProperty.call(t,r)&&(n[r]=t[r]);return n.default=t,n}(r(0));function e(t,n,r){var a=n[0],e=n[1],u=n[2],o=n[3],i=r[0],s=r[1],c=r[2],f=r[3];return t[0]=a*i+u*s,t[1]=e*i+o*s,t[2]=a*c+u*f,t[3]=e*c+o*f,t}function u(t,n,r){return t[0]=n[0]-r[0],t[1]=n[1]-r[1],t[2]=n[2]-r[2],t[3]=n[3]-r[3],t}n.mul=e,n.sub=u},function(t,n,r){"use strict";Object.defineProperty(n,"__esModule",{value:!0}),n.vec4=n.vec3=n.vec2=n.quat2=n.quat=n.mat4=n.mat3=n.mat2d=n.mat2=n.glMatrix=void 0;var a=l(r(0)),e=l(r(9)),u=l(r(8)),o=l(r(5)),i=l(r(4)),s=l(r(3)),c=l(r(7)),f=l(r(6)),M=l(r(2)),h=l(r(1));function l(t){if(t&&t.__esModule)return t;var n={};if(null!=t)for(var r in t)Object.prototype.hasOwnProperty.call(t,r)&&(n[r]=t[r]);return n.default=t,n}n.glMatrix=a,n.mat2=e,n.mat2d=u,n.mat3=o,n.mat4=i,n.quat=s,n.quat2=c,n.vec2=f,n.vec3=M,n.vec4=h}])});

/***/ }),
/* 3 */
/***/ (function(module, exports, __webpack_require__) {

	'use strict';
	
	Object.defineProperty(exports, "__esModule", {
	  value: true
	});
	
	var _createClass = function () { function defineProperties(target, props) { for (var i = 0; i < props.length; i++) { var descriptor = props[i]; descriptor.enumerable = descriptor.enumerable || false; descriptor.configurable = true; if ("value" in descriptor) descriptor.writable = true; Object.defineProperty(target, descriptor.key, descriptor); } } return function (Constructor, protoProps, staticProps) { if (protoProps) defineProperties(Constructor.prototype, protoProps); if (staticProps) defineProperties(Constructor, staticProps); return Constructor; }; }();
	
	exports.default = function (gl) {
	  var _require = __webpack_require__(4)(gl),
	      setupFramebufferTexture = _require.setupFramebufferTexture;
	
	  var MACGrid = function () {
	    function MACGrid(bound, cellSize) {
	      _classCallCheck(this, MACGrid);
	
	      this.cellSize = cellSize;
	      this.min = _glMatrix.vec3.fromValues(bound.minX, bound.minY, bound.minZ);
	      // N cells need N + 1 faces along their normal. Derive both the
	      // particle clamp and the allocation from the same integer dimensions.
	      this.count = _glMatrix.vec3.fromValues(1 + Math.ceil((bound.maxX - bound.minX) / cellSize), 1 + Math.ceil((bound.maxY - bound.minY) / cellSize), 1 + Math.ceil((bound.maxZ - bound.minZ) / cellSize));
	      this.max = _glMatrix.vec3.fromValues(this.min[0] + (this.count[0] - 1) * cellSize, this.min[1] + (this.count[1] - 1) * cellSize, this.min[2] + (this.count[2] - 1) * cellSize);
	
	      var minPixels = this.count[0] * this.count[1] * this.count[2];
	      // The grid uses nearest sampling and clamp-to-edge. A tight square
	      // avoids a 4x jump in pressure-pass work at power-of-two thresholds.
	      this.textureLength = Math.ceil(Math.sqrt(minPixels));
	
	      this.A = {
	        tex: gl.createTexture(),
	        fbo: gl.createFramebuffer()
	      };
	
	      this.B = {
	        tex: gl.createTexture(),
	        fbo: gl.createFramebuffer()
	      };
	
	      this.old = {
	        tex: gl.createTexture(),
	        fbo: gl.createFramebuffer()
	      };
	
	      this.T = {
	        tex: gl.createTexture(),
	        fbo: gl.createFramebuffer()
	      };
	
	      this.P = {
	        tex: gl.createTexture(),
	        fbo: gl.createFramebuffer()
	      };
	
	      this.div = {
	        tex: gl.createTexture(),
	        fbo: gl.createFramebuffer()
	      };
	
	      this.MIC1 = {
	        tex: gl.createTexture(),
	        fbo: gl.createFramebuffer()
	      };
	
	      this.PCG1 = {
	        tex: gl.createTexture(),
	        fbo: gl.createFramebuffer()
	      };
	
	      this.PCG2 = {
	        tex: gl.createTexture(),
	        fbo: gl.createFramebuffer()
	      };
	
	      this.Type = {
	        tex: this.B.tex,
	        fbo: this.B.fbo
	      };
	
	      setupFramebufferTexture(this.A.tex, this.A.fbo, this.textureLength, this.textureLength, null);
	      setupFramebufferTexture(this.B.tex, this.B.fbo, this.textureLength, this.textureLength, null);
	      setupFramebufferTexture(this.old.tex, this.old.fbo, this.textureLength, this.textureLength, null);
	      setupFramebufferTexture(this.T.tex, this.T.fbo, this.textureLength, this.textureLength, null);
	      setupFramebufferTexture(this.P.tex, this.P.fbo, this.textureLength, this.textureLength, null);
	      setupFramebufferTexture(this.div.tex, this.div.fbo, this.textureLength, this.textureLength, null);
	      setupFramebufferTexture(this.MIC1.tex, this.MIC1.fbo, this.textureLength, this.textureLength, null);
	      setupFramebufferTexture(this.PCG1.tex, this.PCG1.fbo, this.textureLength, this.textureLength, null);
	      setupFramebufferTexture(this.PCG2.tex, this.PCG2.fbo, this.textureLength, this.textureLength, null);
	
	      console.log(this);
	    }
	
	    _createClass(MACGrid, [{
	      key: 'swap',
	      value: function swap() {
	        var temp = this.A;
	        this.A = this.B;
	        this.B = temp;
	      }
	    }]);
	
	    return MACGrid;
	  }();
	
	  return {
	    MACGrid: MACGrid
	  };
	};
	
	var _glMatrix = __webpack_require__(2);
	
	function _classCallCheck(instance, Constructor) { if (!(instance instanceof Constructor)) { throw new TypeError("Cannot call a class as a function"); } }

/***/ }),
/* 4 */
/***/ (function(module, exports) {

	'use strict';
	
	module.exports = function (gl) {
	  function getShader(source, type) {
	    var shader = gl.createShader(type);
	    // Mobile GLSL defaults can truncate texture reads and flattened indices.
	    gl.shaderSource(shader, 'precision highp sampler2D;\nprecision highp int;\n' + source);
	    gl.compileShader(shader);
	
	    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
	      console.error("Could not compile shader!");
	      console.error(source);
	      console.error(gl.getShaderInfoLog(shader));
	    }
	    return shader;
	  }
	
	  function addShaders(program, shaders) {
	    for (var i = 0; i < shaders.length; ++i) {
	      gl.attachShader(program, shaders[i]);
	    }
	
	    gl.linkProgram(program);
	
	    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
	      console.error("Failed to link program");
	      console.error(gl.getProgramInfoLog(program));
	    }
	  }
	
	  function setupFramebufferTexture(tex, fbo, width, height, buffer) {
	    var halfFloat = arguments.length > 5 && arguments[5] !== undefined ? arguments[5] : false;
	
	    gl.bindTexture(gl.TEXTURE_2D, tex);
	    if (halfFloat) {
	      var type = gl.webgl2 ? gl.HALF_FLOAT : gl.getExtension('OES_texture_half_float').HALF_FLOAT_OES;
	      gl.texImage2D(gl.TEXTURE_2D, 0, gl.webgl2 ? gl.RGBA16F : gl.RGBA, width, height, 0, gl.RGBA, type, buffer);
	    } else if (gl.webgl2) {
	      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA32F, width, height, 0, gl.RGBA, gl.FLOAT, buffer);
	    } else {
	      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, width, height, 0, gl.RGBA, gl.FLOAT, buffer);
	    }
	    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
	    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
	    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
	    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
	    gl.bindTexture(gl.TEXTURE_2D, null);
	    gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
	    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
	    if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE) {
	      throw new Error('Incomplete simulation framebuffer (' + width + ' × ' + height + ')');
	    }
	    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
	  }
	
	  return {
	    getShader: getShader,
	    addShaders: addShaders,
	    setupFramebufferTexture: setupFramebufferTexture
	  };
	};

/***/ }),
/* 5 */
/***/ (function(module, exports, __webpack_require__) {

	'use strict';
	
	Object.defineProperty(exports, "__esModule", {
	  value: true
	});
	
	var _createClass = function () { function defineProperties(target, props) { for (var i = 0; i < props.length; i++) { var descriptor = props[i]; descriptor.enumerable = descriptor.enumerable || false; descriptor.configurable = true; if ("value" in descriptor) descriptor.writable = true; Object.defineProperty(target, descriptor.key, descriptor); } } return function (Constructor, protoProps, staticProps) { if (protoProps) defineProperties(Constructor.prototype, protoProps); if (staticProps) defineProperties(Constructor, staticProps); return Constructor; }; }();
	
	exports._ParticleBuffer = _ParticleBuffer;
	
	function _possibleConstructorReturn(self, call) { if (!self) { throw new ReferenceError("this hasn't been initialised - super() hasn't been called"); } return call && (typeof call === "object" || typeof call === "function") ? call : self; }
	
	function _inherits(subClass, superClass) { if (typeof superClass !== "function" && superClass !== null) { throw new TypeError("Super expression must either be null or a function, not " + typeof superClass); } subClass.prototype = Object.create(superClass && superClass.prototype, { constructor: { value: subClass, enumerable: false, writable: true, configurable: true } }); if (superClass) Object.setPrototypeOf ? Object.setPrototypeOf(subClass, superClass) : subClass.__proto__ = superClass; }
	
	function _classCallCheck(instance, Constructor) { if (!(instance instanceof Constructor)) { throw new TypeError("Cannot call a class as a function"); } }
	
	var ATTRIB_COUNT = 8;
	
	function Particle(i, buffer) {
	  var particle = {};
	  Object.defineProperty(particle, 'px', {
	    get: function get() {
	      return buffer[ATTRIB_COUNT * i + 0];
	    }
	  });
	  Object.defineProperty(particle, 'py', {
	    get: function get() {
	      return buffer[ATTRIB_COUNT * i + 1];
	    }
	  });
	  Object.defineProperty(particle, 'pz', {
	    get: function get() {
	      return buffer[ATTRIB_COUNT * i + 2];
	    }
	  });
	  Object.defineProperty(particle, 'vx', {
	    get: function get() {
	      return buffer[ATTRIB_COUNT * i + 4];
	    }
	  });
	  Object.defineProperty(particle, 'vy', {
	    get: function get() {
	      return buffer[ATTRIB_COUNT * i + 5];
	    }
	  });
	  Object.defineProperty(particle, 'vz', {
	    get: function get() {
	      return buffer[ATTRIB_COUNT * i + 6];
	    }
	  });
	
	  return particle;
	}
	
	function _ParticleBuffer(gl) {
	  var _require = __webpack_require__(4)(gl),
	      setupFramebufferTexture = _require.setupFramebufferTexture;
	
	  return function ParticleBuffer() {
	    var particles = [];
	
	    var particleBuffer;
	
	    particleBuffer = {
	      addRegion: function addRegion(region) {
	        region.particleIterator(function (x, y, z) {
	          var halfSpacing = arguments.length > 3 && arguments[3] !== undefined ? arguments[3] : 0;
	
	          particles.push(x);
	          particles.push(y);
	          particles.push(z);
	          particles.push(Math.random()); // filler
	          particles.push(0);
	          particles.push(0);
	          particles.push(0);
	          particles.push(halfSpacing); // wall clearance for the particle center
	        });
	      },
	
	      create: function create() {
	        // particleBuffer.buffer = Float32Array.from(particles)
	
	        var minPixels = particles.length / 3;
	        particleBuffer.textureLength = Math.pow(2, Math.ceil(Math.log2(Math.ceil(Math.sqrt(minPixels)))));
	
	        var ids = new Float32Array(particleBuffer.length);
	        particleBuffer.buffer = new Float32Array(4 * particleBuffer.textureLength * particleBuffer.textureLength);
	        for (var i = 0; i < particles.length; ++i) {
	          particleBuffer.buffer[i] = particles[i];
	          ids[i] = i;
	        }
	
	        particleBuffer.A = {
	          tex: gl.createTexture(),
	          fbo: gl.createFramebuffer()
	        };
	
	        particleBuffer.B = {
	          tex: gl.createTexture(),
	          fbo: gl.createFramebuffer()
	        };
	
	        setupFramebufferTexture(particleBuffer.A.tex, particleBuffer.A.fbo, particleBuffer.textureLength, particleBuffer.textureLength, particleBuffer.buffer);
	        setupFramebufferTexture(particleBuffer.B.tex, particleBuffer.B.fbo, particleBuffer.textureLength, particleBuffer.textureLength, particleBuffer.buffer);
	
	        particleBuffer.ids = gl.createBuffer();
	        gl.bindBuffer(gl.ARRAY_BUFFER, particleBuffer.ids);
	        gl.bufferData(gl.ARRAY_BUFFER, ids, gl.STATIC_DRAW);
	        gl.bindBuffer(gl.ARRAY_BUFFER, null);
	
	        console.log('Created ' + particles.length / ATTRIB_COUNT + ' particles');
	      },
	
	      particle: function particle(i) {
	        return Particle(i, particleBuffer.buffer);
	      },
	
	      get length() {
	        return particles.length / ATTRIB_COUNT;
	      },
	
	      swap: function swap() {
	        var temp = particleBuffer.A;
	        particleBuffer.A = particleBuffer.B;
	        particleBuffer.B = temp;
	      },
	
	
	      buffer: null
	    };
	
	    return particleBuffer;
	  };
	}
	
	var ParticleRegion = function ParticleRegion(density) {
	  _classCallCheck(this, ParticleRegion);
	
	  this.density = density;
	};
	
	var BoxRegion = exports.BoxRegion = function (_ParticleRegion) {
	  _inherits(BoxRegion, _ParticleRegion);
	
	  function BoxRegion(density, bound) {
	    _classCallCheck(this, BoxRegion);
	
	    var _this = _possibleConstructorReturn(this, (BoxRegion.__proto__ || Object.getPrototypeOf(BoxRegion)).call(this, density));
	
	    _this.bound = bound;
	    return _this;
	  }
	
	  _createClass(BoxRegion, [{
	    key: 'particleIterator',
	    value: function particleIterator(cb) {
	      var length = 1 / Math.cbrt(this.density);
	      for (var x = this.bound.minX; x < this.bound.maxX; x += length) {
	        for (var y = this.bound.minY; y < this.bound.maxY; y += length) {
	          for (var z = this.bound.minZ; z < this.bound.maxZ; z += length) {
	            cb(x, y, z, 0.5 * length);
	          }
	        }
	      }
	    }
	  }]);
	
	  return BoxRegion;
	}(ParticleRegion);

/***/ }),
/* 6 */
/***/ (function(module, exports, __webpack_require__) {

	'use strict';
	
	Object.defineProperty(exports, "__esModule", {
	    value: true
	});
	
	exports.default = function (gl) {
	    var _ref = arguments.length > 1 && arguments[1] !== undefined ? arguments[1] : {},
	        _ref$allowFloatBlend = _ref.allowFloatBlend,
	        allowFloatBlend = _ref$allowFloatBlend === undefined ? true : _ref$allowFloatBlend;
	
	    // Rendering into RGBA32F does not imply support for additive blending.
	    var floatBlend = allowFloatBlend && !!gl.getExtension('EXT_float_blend');
	
	    var _require = __webpack_require__(4)(gl),
	        getShader = _require.getShader,
	        addShaders = _require.addShaders,
	        setupFramebufferTexture = _require.setupFramebufferTexture;
	
	    var quad_vbo = function () {
	        var buffer = gl.createBuffer();
	        gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
	        gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1.0, -1.0, 1.0, -1.0, -1.0, 1.0, 1.0, 1.0]), gl.STATIC_DRAW);
	        return buffer;
	    }();
	
	    function Sim(grid, particles, solverSteps) {
	
	        function scratchTarget(size) {
	            var halfFloat = arguments.length > 1 && arguments[1] !== undefined ? arguments[1] : false;
	
	            var target = { tex: gl.createTexture(), fbo: gl.createFramebuffer() };
	            setupFramebufferTexture(target.tex, target.fbo, size, size, null, halfFloat);
	            return target;
	        }
	
	        var projectToGrid = function () {
	            var prog = gl.createProgram();
	
	            var vs = getShader(__webpack_require__(7), gl.VERTEX_SHADER);
	            var fs = getShader(__webpack_require__(8), gl.FRAGMENT_SHADER);
	            addShaders(prog, [vs, fs]);
	
	            var u_min = gl.getUniformLocation(prog, "u_min");
	            var u_count = gl.getUniformLocation(prog, "u_count");
	            var u_goffset = gl.getUniformLocation(prog, "u_goffset");
	            var u_cellSize = gl.getUniformLocation(prog, "u_cellSize");
	            var u_texLength = gl.getUniformLocation(prog, "u_texLength");
	            var u_g = gl.getUniformLocation(prog, "u_g");
	
	            var v_id = gl.getAttribLocation(prog, "v_id");
	            var u_particles = gl.getUniformLocation(prog, "u_particles");
	            var u_particleTexLength = gl.getUniformLocation(prog, "u_particleTexLength");
	
	            var progAvg = gl.createProgram();
	
	            var vsAvg = getShader(__webpack_require__(9), gl.VERTEX_SHADER);
	            var fsAvg = getShader(__webpack_require__(10), gl.FRAGMENT_SHADER);
	            addShaders(progAvg, [vsAvg, fsAvg]);
	
	            var v_pos = gl.getAttribLocation(progAvg, "v_pos");
	            var sums = ['u_sumX', 'u_sumY', 'u_sumZ'].map(function (name) {
	                return gl.getUniformLocation(progAvg, name);
	            });
	            // Only the local weighted sums need to be blendable. Normalize
	            // into the full-precision grid before computing the FLIP delta.
	            var size = grid.textureLength;
	            var scratch = scratchTarget(size, !floatBlend);
	            var halfTargets = floatBlend ? null : [scratchTarget(size, true), scratch, scratchTarget(size, true)];
	
	            return function () {
	                // B and old are available until the next grid swap and copy.
	                var targets = halfTargets || [grid.B, scratch, grid.old];
	                gl.useProgram(prog);
	
	                gl.activeTexture(gl.TEXTURE0);
	                gl.bindTexture(gl.TEXTURE_2D, particles.A.tex);
	                gl.uniform1i(u_particles, 0);
	
	                gl.uniform1i(u_particleTexLength, particles.textureLength);
	
	                gl.uniform3fv(u_min, grid.min);
	                gl.uniform3i(u_count, grid.count[0], grid.count[1], grid.count[2]);
	                gl.uniform1f(u_cellSize, grid.cellSize);
	                gl.uniform1i(u_texLength, grid.textureLength);
	
	                gl.bindBuffer(gl.ARRAY_BUFFER, particles.ids);
	                gl.enableVertexAttribArray(v_id);
	                gl.vertexAttribPointer(v_id, 1, gl.FLOAT, false, 0, 0);
	
	                gl.viewport(0, 0, grid.textureLength, grid.textureLength);
	                gl.enable(gl.BLEND);
	                gl.blendFunc(gl.ONE, gl.ONE);
	                for (var g = 0; g < 3; ++g) {
	                    gl.bindFramebuffer(gl.FRAMEBUFFER, targets[g].fbo);
	                    gl.clear(gl.COLOR_BUFFER_BIT);
	                    gl.uniform1i(u_g, g);
	                    for (var i = 0; i <= 1; ++i) {
	                        for (var j = 0; j <= 1; ++j) {
	                            for (var k = 0; k <= 1; ++k) {
	                                gl.uniform3i(u_goffset, i, j, k);
	                                gl.drawArrays(gl.POINTS, 0, particles.length);
	                            }
	                        }
	                    }
	                }
	                gl.disable(gl.BLEND);
	                gl.disableVertexAttribArray(v_id);
	
	                gl.useProgram(progAvg);
	                gl.bindFramebuffer(gl.FRAMEBUFFER, grid.A.fbo);
	                for (var _g = 0; _g < 3; ++_g) {
	                    gl.activeTexture(gl.TEXTURE0 + _g);
	                    gl.bindTexture(gl.TEXTURE_2D, targets[_g].tex);
	                    gl.uniform1i(sums[_g], _g);
	                }
	                gl.bindBuffer(gl.ARRAY_BUFFER, quad_vbo);
	                gl.enableVertexAttribArray(v_pos);
	                gl.vertexAttribPointer(v_pos, 2, gl.FLOAT, false, 0, 0);
	                gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
	                gl.disableVertexAttribArray(v_pos);
	            };
	        }();
	
	        var copyGrid = function () {
	            var prog = gl.createProgram();
	
	            var vs = getShader(__webpack_require__(9), gl.VERTEX_SHADER);
	            var fs = getShader(__webpack_require__(11), gl.FRAGMENT_SHADER);
	            addShaders(prog, [vs, fs]);
	
	            var v_pos = gl.getAttribLocation(prog, "v_pos");
	            var u_grid = gl.getUniformLocation(prog, "u_grid");
	
	            return function () {
	                gl.useProgram(prog);
	
	                gl.activeTexture(gl.TEXTURE0);
	                gl.bindTexture(gl.TEXTURE_2D, grid.A.tex);
	                gl.uniform1i(u_grid, 0);
	
	                gl.bindFramebuffer(gl.FRAMEBUFFER, grid.old.fbo);
	                gl.clear(gl.COLOR_BUFFER_BIT);
	                gl.viewport(0, 0, grid.textureLength, grid.textureLength);
	
	                gl.bindBuffer(gl.ARRAY_BUFFER, quad_vbo);
	                gl.enableVertexAttribArray(v_pos);
	                gl.vertexAttribPointer(v_pos, 2, gl.FLOAT, false, 0, 0);
	
	                gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
	                gl.disableVertexAttribArray(v_pos);
	            };
	        }();
	
	        var gravityUpdate = function () {
	            var prog = gl.createProgram();
	
	            var vs = getShader(__webpack_require__(9), gl.VERTEX_SHADER);
	            var fs = getShader(__webpack_require__(12), gl.FRAGMENT_SHADER);
	            addShaders(prog, [vs, fs]);
	
	            var v_pos = gl.getAttribLocation(prog, "v_pos");
	            var gU_old = gl.getUniformLocation(prog, "gU_old");
	            var u_t = gl.getUniformLocation(prog, "u_t");
	
	            var u_types = gl.getUniformLocation(prog, "u_types");
	            var u_texLength = gl.getUniformLocation(prog, "u_texLength");
	            var u_count = gl.getUniformLocation(prog, "u_count");
	
	            return function (t) {
	                gl.bindFramebuffer(gl.FRAMEBUFFER, grid.B.fbo);
	                gl.viewport(0, 0, grid.textureLength, grid.textureLength);
	
	                gl.useProgram(prog);
	
	                gl.activeTexture(gl.TEXTURE0);
	                gl.bindTexture(gl.TEXTURE_2D, grid.A.tex);
	                gl.uniform1i(gU_old, 0);
	                gl.uniform1f(u_t, t);
	
	                gl.activeTexture(gl.TEXTURE1);
	                gl.bindTexture(gl.TEXTURE_2D, grid.T.tex);
	                gl.uniform1i(u_types, 1);
	
	                gl.uniform1i(u_texLength, grid.textureLength);
	                gl.uniform3i(u_count, grid.count[0], grid.count[1], grid.count[2]);
	
	                gl.bindBuffer(gl.ARRAY_BUFFER, quad_vbo);
	
	                gl.enableVertexAttribArray(v_pos);
	                gl.vertexAttribPointer(v_pos, 2, gl.FLOAT, false, 0, 0);
	
	                gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
	
	                gl.disableVertexAttribArray(v_pos);
	
	                grid.swap();
	            };
	        }();
	
	        var markCells = function () {
	            var prog = gl.createProgram();
	
	            var vs = getShader(__webpack_require__(13), gl.VERTEX_SHADER);
	            var fs = getShader(__webpack_require__(14), gl.FRAGMENT_SHADER);
	            addShaders(prog, [vs, fs]);
	
	            var u_min = gl.getUniformLocation(prog, "u_min");
	            var u_count = gl.getUniformLocation(prog, "u_count");
	            var u_cellSize = gl.getUniformLocation(prog, "u_cellSize");
	            var u_texLength = gl.getUniformLocation(prog, "u_texLength");
	            var u_particles = gl.getUniformLocation(prog, "u_particles");
	            var u_particleTexLength = gl.getUniformLocation(prog, "u_particleTexLength");
	
	            var v_id = gl.getAttribLocation(prog, "v_id");
	
	            return function () {
	                gl.useProgram(prog);
	
	                gl.bindFramebuffer(gl.FRAMEBUFFER, grid.T.fbo);
	                gl.viewport(0, 0, grid.textureLength, grid.textureLength);
	                gl.clear(gl.COLOR_BUFFER_BIT);
	
	                gl.activeTexture(gl.TEXTURE0);
	                gl.bindTexture(gl.TEXTURE_2D, particles.A.tex);
	                gl.uniform1i(u_particles, 0);
	
	                gl.uniform1i(u_texLength, grid.textureLength);
	                gl.uniform1i(u_particleTexLength, particles.textureLength);
	                gl.uniform1f(u_cellSize, grid.cellSize);
	                gl.uniform3fv(u_min, grid.min);
	                gl.uniform3i(u_count, grid.count[0], grid.count[1], grid.count[2]);
	
	                // A pressure row belongs only to a cell containing a particle.
	                gl.bindBuffer(gl.ARRAY_BUFFER, particles.ids);
	                gl.enableVertexAttribArray(v_id);
	                gl.vertexAttribPointer(v_id, 1, gl.FLOAT, false, 0, 0);
	                gl.drawArrays(gl.POINTS, 0, particles.length);
	                gl.disableVertexAttribArray(v_id);
	            };
	        }();
	
	        var enforceBoundary = function () {
	            var prog = gl.createProgram();
	
	            var vs = getShader(__webpack_require__(9), gl.VERTEX_SHADER);
	            var fs = getShader(__webpack_require__(15), gl.FRAGMENT_SHADER);
	            addShaders(prog, [vs, fs]);
	
	            var v_pos = gl.getAttribLocation(prog, "v_pos");
	            var u_texLength = gl.getUniformLocation(prog, "u_texLength");
	            var u_grid = gl.getUniformLocation(prog, "u_grid");
	            var u_types = gl.getUniformLocation(prog, "u_types");
	            var u_count = gl.getUniformLocation(prog, "u_count");
	
	            return function () {
	                gl.useProgram(prog);
	
	                gl.activeTexture(gl.TEXTURE0);
	                gl.bindTexture(gl.TEXTURE_2D, grid.A.tex);
	                gl.uniform1i(u_grid, 0);
	
	                gl.activeTexture(gl.TEXTURE1);
	                gl.bindTexture(gl.TEXTURE_2D, grid.T.tex);
	                gl.uniform1i(u_types, 1);
	
	                gl.uniform1i(u_texLength, grid.textureLength);
	                gl.uniform3i(u_count, grid.count[0], grid.count[1], grid.count[2]);
	
	                gl.bindFramebuffer(gl.FRAMEBUFFER, grid.B.fbo);
	                gl.viewport(0, 0, grid.textureLength, grid.textureLength);
	
	                gl.bindBuffer(gl.ARRAY_BUFFER, quad_vbo);
	
	                gl.enableVertexAttribArray(v_pos);
	                gl.vertexAttribPointer(v_pos, 2, gl.FLOAT, false, 0, 0);
	
	                gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
	
	                gl.disableVertexAttribArray(v_pos);
	
	                grid.swap();
	            };
	        }();
	
	        var pressureSolve = function () {
	
	            var tempTex = scratchTarget(2);
	
	            // An entire grid's dot product can overflow FP16 or lose small
	            // residuals. Reduce in FP32 without blending on those devices.
	            function makeReduction() {
	                var prog = gl.createProgram();
	                addShaders(prog, [getShader(__webpack_require__(9), gl.VERTEX_SHADER), getShader(__webpack_require__(16), gl.FRAGMENT_SHADER)]);
	                var position = gl.getAttribLocation(prog, 'v_pos');
	                var input = gl.getUniformLocation(prog, 'u_input');
	                var inputSize = gl.getUniformLocation(prog, 'u_inputSize');
	                var outputSize = gl.getUniformLocation(prog, 'u_outputSize');
	                var product = gl.getUniformLocation(prog, 'u_product');
	                var levels = [];
	                var size = grid.textureLength;
	                do {
	                    var next = Math.ceil(size / 8);
	                    var target = next === 1 ? tempTex : scratchTarget(next);
	                    levels.push({ size: size, next: next, target: target });
	                    size = next;
	                } while (size > 1);
	
	                return function (x, y, operation) {
	                    gl.useProgram(prog);
	                    gl.activeTexture(gl.TEXTURE0);
	                    gl.uniform1i(input, 0);
	                    gl.bindBuffer(gl.ARRAY_BUFFER, quad_vbo);
	                    gl.enableVertexAttribArray(position);
	                    gl.vertexAttribPointer(position, 2, gl.FLOAT, false, 0, 0);
	                    var source = grid.PCG1;
	                    for (var i = 0; i < levels.length; ++i) {
	                        var _levels$i = levels[i],
	                            _size = _levels$i.size,
	                            _next = _levels$i.next,
	                            _target = _levels$i.target;
	
	                        gl.bindTexture(gl.TEXTURE_2D, source.tex);
	                        gl.bindFramebuffer(gl.FRAMEBUFFER, _target.fbo);
	                        gl.uniform1f(inputSize, _size);
	                        gl.uniform1f(outputSize, _next);
	                        gl.uniform1i(product, i === 0 ? operation : 0);
	                        // Only touch the requested scalar in the shared 2x2 target.
	                        if (_next === 1) gl.viewport(x, y, 1, 1);else gl.viewport(0, 0, _next, _next);
	                        gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
	                        source = _target;
	                    }
	                    gl.disableVertexAttribArray(position);
	                };
	            }
	            var reduce = floatBlend ? null : makeReduction();
	
	            var buildA = function () {
	                var prog = gl.createProgram();
	
	                var vs = getShader(__webpack_require__(9), gl.VERTEX_SHADER);
	                var fs = getShader(__webpack_require__(17), gl.FRAGMENT_SHADER);
	                addShaders(prog, [vs, fs]);
	
	                var u_count = gl.getUniformLocation(prog, "u_count");
	                var u_types = gl.getUniformLocation(prog, "u_types");
	                var u_texLength = gl.getUniformLocation(prog, "u_texLength");
	
	                var v_pos = gl.getAttribLocation(prog, "v_pos");
	
	                return function () {
	                    gl.useProgram(prog);
	
	                    gl.activeTexture(gl.TEXTURE0);
	                    gl.bindTexture(gl.TEXTURE_2D, grid.T.tex);
	                    gl.uniform1i(u_types, 0);
	                    gl.uniform1i(u_texLength, grid.textureLength);
	                    gl.uniform3i(u_count, grid.count[0], grid.count[1], grid.count[2]);
	
	                    gl.bindFramebuffer(gl.FRAMEBUFFER, grid.P.fbo);
	                    gl.clearColor(0, 0, 0, 0);
	                    gl.clear(gl.COLOR_BUFFER_BIT);
	                    gl.viewport(0, 0, grid.textureLength, grid.textureLength);
	
	                    gl.bindBuffer(gl.ARRAY_BUFFER, quad_vbo);
	
	                    gl.enableVertexAttribArray(v_pos);
	                    gl.vertexAttribPointer(v_pos, 2, gl.FLOAT, false, 0, 0);
	
	                    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
	
	                    gl.disableVertexAttribArray(v_pos);
	                };
	            }();
	
	            var setupb = function () {
	                var prog = gl.createProgram();
	
	                var vs = getShader(__webpack_require__(9), gl.VERTEX_SHADER);
	                var fs = getShader(__webpack_require__(18), gl.FRAGMENT_SHADER);
	                addShaders(prog, [vs, fs]);
	
	                var v_pos = gl.getAttribLocation(prog, "v_pos");
	                var u_count = gl.getUniformLocation(prog, "u_count");
	                var u_types = gl.getUniformLocation(prog, "u_types");
	                var u_A = gl.getUniformLocation(prog, "u_A");
	                var u_texLength = gl.getUniformLocation(prog, "u_texLength");
	                var u_scale = gl.getUniformLocation(prog, "u_scale");
	
	                return function () {
	                    gl.useProgram(prog);
	
	                    gl.activeTexture(gl.TEXTURE0);
	                    gl.bindTexture(gl.TEXTURE_2D, grid.T.tex);
	                    gl.uniform1i(u_types, 0);
	                    gl.activeTexture(gl.TEXTURE1);
	                    gl.bindTexture(gl.TEXTURE_2D, grid.A.tex);
	                    gl.uniform1i(u_A, 1);
	                    gl.uniform1i(u_texLength, grid.textureLength);
	                    gl.uniform3i(u_count, grid.count[0], grid.count[1], grid.count[2]);
	                    gl.uniform1f(u_scale, 1.0 / grid.cellSize);
	
	                    gl.bindFramebuffer(gl.FRAMEBUFFER, grid.PCG1.fbo);
	                    gl.clearColor(0, 0, 0, 0);
	                    gl.clear(gl.COLOR_BUFFER_BIT);
	                    gl.viewport(0, 0, grid.textureLength, grid.textureLength);
	
	                    gl.bindBuffer(gl.ARRAY_BUFFER, quad_vbo);
	
	                    gl.enableVertexAttribArray(v_pos);
	                    gl.vertexAttribPointer(v_pos, 2, gl.FLOAT, false, 0, 0);
	
	                    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
	
	                    gl.bindFramebuffer(gl.FRAMEBUFFER, grid.div.fbo);
	
	                    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
	
	                    gl.disableVertexAttribArray(v_pos);
	                };
	            }();
	
	            // Red-black IC(0) has no same-color dependencies for this stencil.
	            // Compute all inverse pivots once, then use two passes per application.
	            var buildIC = function () {
	                var prog = gl.createProgram();
	                var vs = getShader(__webpack_require__(9), gl.VERTEX_SHADER);
	                var fs = getShader(__webpack_require__(19), gl.FRAGMENT_SHADER);
	                addShaders(prog, [vs, fs]);
	                var v_pos = gl.getAttribLocation(prog, "v_pos");
	                var u_A = gl.getUniformLocation(prog, "u_A");
	                var u_count = gl.getUniformLocation(prog, "u_count");
	                var u_texLength = gl.getUniformLocation(prog, "u_texLength");
	                return function () {
	                    gl.useProgram(prog);
	                    gl.activeTexture(gl.TEXTURE0);
	                    gl.bindTexture(gl.TEXTURE_2D, grid.P.tex);
	                    gl.uniform1i(u_A, 0);
	                    gl.uniform3i(u_count, grid.count[0], grid.count[1], grid.count[2]);
	                    gl.uniform1i(u_texLength, grid.textureLength);
	                    gl.bindFramebuffer(gl.FRAMEBUFFER, grid.MIC1.fbo);
	                    gl.viewport(0, 0, grid.textureLength, grid.textureLength);
	                    gl.bindBuffer(gl.ARRAY_BUFFER, quad_vbo);
	                    gl.enableVertexAttribArray(v_pos);
	                    gl.vertexAttribPointer(v_pos, 2, gl.FLOAT, false, 0, 0);
	                    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
	                    gl.disableVertexAttribArray(v_pos);
	                };
	            }();
	
	            function makePreconditioner(source, matrixName, matrix) {
	                var prog = gl.createProgram();
	                var vs = getShader(__webpack_require__(9), gl.VERTEX_SHADER);
	                var fs = getShader(source, gl.FRAGMENT_SHADER);
	                addShaders(prog, [vs, fs]);
	                var v_pos = gl.getAttribLocation(prog, "v_pos");
	                var u_matrix = gl.getUniformLocation(prog, matrixName);
	                var u_pcg = gl.getUniformLocation(prog, "u_pcg");
	                var u_step = gl.getUniformLocation(prog, "u_step");
	                var u_setS = gl.getUniformLocation(prog, "u_setS");
	                var u_count = gl.getUniformLocation(prog, "u_count");
	                var u_texLength = gl.getUniformLocation(prog, "u_texLength");
	
	                return function (setS) {
	                    gl.useProgram(prog);
	                    gl.activeTexture(gl.TEXTURE0);
	                    gl.bindTexture(gl.TEXTURE_2D, matrix.tex);
	                    gl.uniform1i(u_matrix, 0);
	                    gl.uniform1i(u_setS, setS);
	                    gl.uniform3i(u_count, grid.count[0], grid.count[1], grid.count[2]);
	                    gl.uniform1i(u_texLength, grid.textureLength);
	                    gl.viewport(0, 0, grid.textureLength, grid.textureLength);
	                    gl.bindBuffer(gl.ARRAY_BUFFER, quad_vbo);
	                    gl.enableVertexAttribArray(v_pos);
	                    gl.vertexAttribPointer(v_pos, 2, gl.FLOAT, false, 0, 0);
	                    gl.activeTexture(gl.TEXTURE1);
	                    gl.uniform1i(u_pcg, 1);
	                    for (var pass = 0; pass < 2; ++pass) {
	                        gl.uniform1i(u_step, pass);
	                        gl.bindTexture(gl.TEXTURE_2D, grid.PCG1.tex);
	                        gl.bindFramebuffer(gl.FRAMEBUFFER, grid.PCG2.fbo);
	                        gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
	                        var temp = grid.PCG1;
	                        grid.PCG1 = grid.PCG2;
	                        grid.PCG2 = temp;
	                    }
	                    gl.disableVertexAttribArray(v_pos);
	                };
	            }
	
	            var IPPprecondition = makePreconditioner(__webpack_require__(20), 'u_A', grid.P);
	            var preconditionZ = makePreconditioner(__webpack_require__(21), 'u_pre', grid.MIC1);
	
	            var computeSigma = function () {
	                if (reduce) return function (row, preconditioned) {
	                    return reduce(0, row, preconditioned ? 2 : 1);
	                };
	
	                var prog = gl.createProgram();
	
	                var vs = getShader(__webpack_require__(22), gl.VERTEX_SHADER);
	                var fs = getShader(__webpack_require__(23), gl.FRAGMENT_SHADER);
	                addShaders(prog, [vs, fs]);
	
	                var u_count = gl.getUniformLocation(prog, "u_count");
	                var u_texLength = gl.getUniformLocation(prog, "u_texLength");
	                var u_pcg = gl.getUniformLocation(prog, "u_pcg");
	                var u_preconditioned = gl.getUniformLocation(prog, "u_preconditioned");
	
	                var v_id = gl.getAttribLocation(prog, "v_id");
	
	                var pointCount = grid.count[0] * grid.count[1] * grid.count[2];
	                var pointBuffer = gl.createBuffer();
	                gl.bindBuffer(gl.ARRAY_BUFFER, pointBuffer);
	                var data = new Float32Array(pointCount);
	                for (var i = 0; i < pointCount; ++i) {
	                    data[i] = i;
	                }
	                gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
	                gl.bindBuffer(gl.ARRAY_BUFFER, null);
	
	                return function (sigmaRow, isPreconditioned) {
	                    gl.useProgram(prog);
	
	                    gl.activeTexture(gl.TEXTURE0);
	                    gl.bindTexture(gl.TEXTURE_2D, grid.PCG1.tex);
	                    gl.uniform1i(u_pcg, 0);
	                    gl.uniform1i(u_texLength, grid.textureLength);
	                    gl.uniform3i(u_count, grid.count[0], grid.count[1], grid.count[2]);
	
	                    gl.uniform1i(u_preconditioned, isPreconditioned);
	
	                    gl.bindFramebuffer(gl.FRAMEBUFFER, tempTex.fbo);
	                    gl.enable(gl.SCISSOR_TEST);
	                    gl.viewport(0, sigmaRow, 1, 1);
	                    gl.scissor(0, sigmaRow, 1, 1);
	
	                    gl.clearColor(0, 0, 0, 0);
	                    gl.clear(gl.COLOR_BUFFER_BIT);
	
	                    gl.enable(gl.BLEND);
	                    gl.blendFunc(gl.ONE, gl.ONE);
	                    gl.bindBuffer(gl.ARRAY_BUFFER, pointBuffer);
	                    gl.enableVertexAttribArray(v_id);
	                    gl.vertexAttribPointer(v_id, 1, gl.FLOAT, false, 0, 0);
	                    gl.drawArrays(gl.POINTS, 0, pointCount);
	                    gl.disableVertexAttribArray(v_id);
	                    gl.bindBuffer(gl.ARRAY_BUFFER, null);
	                    gl.disable(gl.BLEND);
	
	                    gl.disable(gl.SCISSOR_TEST);
	
	                    // var buf = new Float32Array(4)
	                    // gl.readPixels(0,0,1,1, gl.RGBA, gl.FLOAT, buf)
	                    // console.log('sigma:', buf)
	                };
	            }();
	
	            var computeAs = function () {
	                var prog = gl.createProgram();
	
	                var vs = getShader(__webpack_require__(9), gl.VERTEX_SHADER);
	                var fs = getShader(__webpack_require__(24), gl.FRAGMENT_SHADER);
	                addShaders(prog, [vs, fs]);
	
	                var u_A = gl.getUniformLocation(prog, "u_A");
	                var u_pcg = gl.getUniformLocation(prog, "u_pcg");
	                var u_count = gl.getUniformLocation(prog, "u_count");
	                var u_texLength = gl.getUniformLocation(prog, "u_texLength");
	                var u_scale = gl.getUniformLocation(prog, "u_scale");
	
	                var v_pos = gl.getAttribLocation(prog, "v_pos");
	
	                return function () {
	                    gl.useProgram(prog);
	
	                    var temp = grid.PCG1;
	                    grid.PCG1 = grid.PCG2;
	                    grid.PCG2 = temp;
	
	                    gl.activeTexture(gl.TEXTURE1);
	                    gl.bindTexture(gl.TEXTURE_2D, grid.PCG2.tex);
	                    gl.uniform1i(u_pcg, 1);
	                    gl.activeTexture(gl.TEXTURE2);
	                    gl.bindTexture(gl.TEXTURE_2D, grid.P.tex);
	                    gl.uniform1i(u_A, 2);
	
	                    gl.uniform1f(u_scale, 1 / (grid.cellSize * grid.cellSize));
	
	                    gl.uniform1i(u_texLength, grid.textureLength);
	                    gl.uniform3i(u_count, grid.count[0], grid.count[1], grid.count[2]);
	
	                    gl.bindBuffer(gl.ARRAY_BUFFER, quad_vbo);
	                    gl.enableVertexAttribArray(v_pos);
	                    gl.vertexAttribPointer(v_pos, 2, gl.FLOAT, false, 0, 0);
	                    gl.bindFramebuffer(gl.FRAMEBUFFER, grid.PCG1.fbo);
	                    gl.viewport(0, 0, grid.textureLength, grid.textureLength);
	                    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
	                    gl.disableVertexAttribArray(v_pos);
	                };
	            }();
	
	            var computeAlpha = function () {
	                if (reduce) return function () {
	                    return reduce(1, 0, 3);
	                };
	
	                var prog = gl.createProgram();
	
	                var vs = getShader(__webpack_require__(25), gl.VERTEX_SHADER);
	                var fs = getShader(__webpack_require__(23), gl.FRAGMENT_SHADER);
	                addShaders(prog, [vs, fs]);
	
	                var u_count = gl.getUniformLocation(prog, "u_count");
	                var u_texLength = gl.getUniformLocation(prog, "u_texLength");
	                var u_pcg = gl.getUniformLocation(prog, "u_pcg");
	
	                var v_id = gl.getAttribLocation(prog, "v_id");
	
	                var pointCount = grid.count[0] * grid.count[1] * grid.count[2];
	                var pointBuffer = gl.createBuffer();
	                gl.bindBuffer(gl.ARRAY_BUFFER, pointBuffer);
	                var data = new Float32Array(pointCount);
	                for (var i = 0; i < pointCount; ++i) {
	                    data[i] = i;
	                }
	                gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
	                gl.bindBuffer(gl.ARRAY_BUFFER, null);
	
	                return function () {
	                    gl.useProgram(prog);
	
	                    gl.activeTexture(gl.TEXTURE0);
	                    gl.bindTexture(gl.TEXTURE_2D, grid.PCG1.tex);
	                    gl.uniform1i(u_pcg, 0);
	                    gl.uniform1i(u_texLength, grid.textureLength);
	                    gl.uniform3i(u_count, grid.count[0], grid.count[1], grid.count[2]);
	
	                    gl.bindFramebuffer(gl.FRAMEBUFFER, tempTex.fbo);
	                    gl.enable(gl.SCISSOR_TEST);
	                    gl.viewport(1, 0, 1, 1);
	                    gl.scissor(1, 0, 1, 1);
	                    gl.clearColor(0, 0, 0, 0);
	                    gl.clear(gl.COLOR_BUFFER_BIT);
	
	                    gl.enable(gl.BLEND);
	                    gl.blendFunc(gl.ONE, gl.ONE);
	                    gl.bindBuffer(gl.ARRAY_BUFFER, pointBuffer);
	                    gl.enableVertexAttribArray(v_id);
	                    gl.vertexAttribPointer(v_id, 1, gl.FLOAT, false, 0, 0);
	                    gl.drawArrays(gl.POINTS, 0, pointCount);
	                    gl.disableVertexAttribArray(v_id);
	                    gl.bindBuffer(gl.ARRAY_BUFFER, null);
	                    gl.disable(gl.BLEND);
	
	                    gl.disable(gl.SCISSOR_TEST);
	
	                    // var buf = new Float32Array(4)
	                    // gl.readPixels(0,0,1,1, gl.RGBA, gl.FLOAT, buf)
	                    // console.log('sigma:', buf[0])
	                    // gl.readPixels(1,0,1,1, gl.RGBA, gl.FLOAT, buf)
	                    // console.log('alphap:', buf[0])
	                };
	            }();
	
	            var updateGuess = function () {
	                var prog = gl.createProgram();
	                var vs = getShader(__webpack_require__(9), gl.VERTEX_SHADER);
	                var fs = getShader(__webpack_require__(26), gl.FRAGMENT_SHADER);
	                addShaders(prog, [vs, fs]);
	
	                var v_pos = gl.getAttribLocation(prog, "v_pos");
	
	                var u_pcg = gl.getUniformLocation(prog, "u_pcg");
	                var u_const = gl.getUniformLocation(prog, "u_const");
	                var u_sigmaRow = gl.getUniformLocation(prog, "u_sigmaRow");
	
	                return function (sigmaRow) {
	                    gl.useProgram(prog);
	
	                    var temp = grid.PCG1;
	                    grid.PCG1 = grid.PCG2;
	                    grid.PCG2 = temp;
	
	                    gl.activeTexture(gl.TEXTURE0);
	                    gl.bindTexture(gl.TEXTURE_2D, grid.PCG2.tex);
	                    gl.uniform1i(u_pcg, 0);
	
	                    gl.activeTexture(gl.TEXTURE1);
	                    gl.bindTexture(gl.TEXTURE_2D, tempTex.tex);
	                    gl.uniform1i(u_const, 1);
	
	                    gl.uniform1f(u_sigmaRow, sigmaRow);
	
	                    gl.bindFramebuffer(gl.FRAMEBUFFER, grid.PCG1.fbo);
	
	                    gl.bindBuffer(gl.ARRAY_BUFFER, quad_vbo);
	
	                    gl.enableVertexAttribArray(v_pos);
	                    gl.vertexAttribPointer(v_pos, 2, gl.FLOAT, false, 0, 0);
	
	                    gl.viewport(0, 0, grid.textureLength, grid.textureLength);
	                    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
	
	                    gl.disableVertexAttribArray(v_pos);
	                };
	            }();
	
	            var updateSearch = function () {
	                var prog = gl.createProgram();
	                var vs = getShader(__webpack_require__(9), gl.VERTEX_SHADER);
	                var fs = getShader(__webpack_require__(27), gl.FRAGMENT_SHADER);
	                addShaders(prog, [vs, fs]);
	
	                var v_pos = gl.getAttribLocation(prog, "v_pos");
	
	                var u_pcg = gl.getUniformLocation(prog, "u_pcg");
	                var u_const = gl.getUniformLocation(prog, "u_const");
	                var u_sigmaRow = gl.getUniformLocation(prog, "u_sigmaRow");
	                var u_preconditioned = gl.getUniformLocation(prog, "u_preconditioned");
	
	                return function (sigmaRow, preconditioned) {
	                    gl.useProgram(prog);
	
	                    var temp = grid.PCG1;
	                    grid.PCG1 = grid.PCG2;
	                    grid.PCG2 = temp;
	
	                    gl.activeTexture(gl.TEXTURE0);
	                    gl.bindTexture(gl.TEXTURE_2D, grid.PCG2.tex);
	                    gl.uniform1i(u_pcg, 0);
	
	                    gl.activeTexture(gl.TEXTURE1);
	                    gl.bindTexture(gl.TEXTURE_2D, tempTex.tex);
	                    gl.uniform1i(u_const, 1);
	
	                    gl.uniform1f(u_sigmaRow, sigmaRow);
	                    gl.uniform1i(u_preconditioned, preconditioned);
	
	                    gl.bindFramebuffer(gl.FRAMEBUFFER, grid.PCG1.fbo);
	
	                    gl.bindBuffer(gl.ARRAY_BUFFER, quad_vbo);
	
	                    gl.enableVertexAttribArray(v_pos);
	                    gl.vertexAttribPointer(v_pos, 2, gl.FLOAT, false, 0, 0);
	
	                    gl.viewport(0, 0, grid.textureLength, grid.textureLength);
	                    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
	
	                    gl.disableVertexAttribArray(v_pos);
	                };
	            }();
	
	            var velocityUpdate = function () {
	                var prog = gl.createProgram();
	                var vs = getShader(__webpack_require__(9), gl.VERTEX_SHADER);
	                var fs = getShader(__webpack_require__(28), gl.FRAGMENT_SHADER);
	                addShaders(prog, [vs, fs]);
	
	                var v_pos = gl.getAttribLocation(prog, "v_pos");
	                var u_texLength = gl.getUniformLocation(prog, "u_texLength");
	                var u_count = gl.getUniformLocation(prog, "u_count");
	
	                var u_grid = gl.getUniformLocation(prog, "u_grid");
	                var u_types = gl.getUniformLocation(prog, "u_types");
	                var u_pcg = gl.getUniformLocation(prog, "u_pcg");
	                var u_scale = gl.getUniformLocation(prog, "u_scale");
	
	                return function (t) {
	                    gl.useProgram(prog);
	
	                    gl.activeTexture(gl.TEXTURE0);
	                    gl.bindTexture(gl.TEXTURE_2D, grid.A.tex);
	                    gl.uniform1i(u_grid, 0);
	
	                    gl.activeTexture(gl.TEXTURE1);
	                    gl.bindTexture(gl.TEXTURE_2D, grid.PCG1.tex);
	                    gl.uniform1i(u_pcg, 1);
	
	                    gl.activeTexture(gl.TEXTURE2);
	                    gl.bindTexture(gl.TEXTURE_2D, grid.T.tex);
	                    gl.uniform1i(u_types, 2);
	
	                    gl.uniform3i(u_count, grid.count[0], grid.count[1], grid.count[2]);
	                    gl.uniform1i(u_texLength, grid.textureLength);
	                    gl.uniform1f(u_scale, 1 / grid.cellSize);
	
	                    gl.bindBuffer(gl.ARRAY_BUFFER, quad_vbo);
	
	                    gl.enableVertexAttribArray(v_pos);
	                    gl.vertexAttribPointer(v_pos, 2, gl.FLOAT, false, 0, 0);
	
	                    gl.bindFramebuffer(gl.FRAMEBUFFER, grid.B.fbo);
	                    gl.viewport(0, 0, grid.textureLength, grid.textureLength);
	                    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
	
	                    gl.disableVertexAttribArray(v_pos);
	
	                    grid.swap();
	                };
	            }();
	
	            return function (t, settings) {
	                buildA();
	                setupb();
	
	                var apply = settings.ipp ? IPPprecondition : preconditionZ;
	                if (settings.precondition) {
	                    if (!settings.ipp) buildIC();
	                    apply(true);
	                }
	
	                // One row holds dot(r, z) for the current iteration, the other for
	                // the next. All matrix and preconditioner passes overwrite z.
	                var sigmaRow = 0;
	                computeSigma(sigmaRow, settings.precondition);
	                for (var i = 0; i < solverSteps; ++i) {
	                    computeAs();
	                    computeAlpha();
	                    updateGuess(sigmaRow);
	                    if (settings.precondition) apply(false);
	                    computeSigma(1 - sigmaRow, settings.precondition);
	                    updateSearch(sigmaRow, settings.precondition);
	                    sigmaRow = 1 - sigmaRow;
	                }
	
	                velocityUpdate(t);
	            };
	        }();
	
	        var extrapolateVelocity = function () {
	
	            var prog = gl.createProgram();
	            var vs = getShader(__webpack_require__(9), gl.VERTEX_SHADER);
	            var fs = getShader(__webpack_require__(29), gl.FRAGMENT_SHADER);
	            addShaders(prog, [vs, fs]);
	
	            var v_pos = gl.getAttribLocation(prog, "v_pos");
	            var u_texLength = gl.getUniformLocation(prog, "u_texLength");
	            var u_first = gl.getUniformLocation(prog, "u_first");
	            var u_extend = gl.getUniformLocation(prog, "u_extend");
	            var u_grid = gl.getUniformLocation(prog, "u_grid");
	            var u_types = gl.getUniformLocation(prog, "u_types");
	            var u_count = gl.getUniformLocation(prog, "u_count");
	
	            return function (layers) {
	                gl.useProgram(prog);
	                gl.uniform1i(u_extend, layers > 1);
	
	                gl.uniform1i(u_grid, 0);
	
	                gl.activeTexture(gl.TEXTURE1);
	                gl.bindTexture(gl.TEXTURE_2D, grid.T.tex);
	                gl.uniform1i(u_types, 1);
	
	                gl.uniform1i(u_texLength, grid.textureLength);
	                gl.uniform3i(u_count, grid.count[0], grid.count[1], grid.count[2]);
	
	                gl.viewport(0, 0, grid.textureLength, grid.textureLength);
	
	                gl.bindBuffer(gl.ARRAY_BUFFER, quad_vbo);
	
	                gl.enableVertexAttribArray(v_pos);
	                gl.vertexAttribPointer(v_pos, 2, gl.FLOAT, false, 0, 0);
	                gl.activeTexture(gl.TEXTURE0);
	                for (var layer = 0; layer < layers; ++layer) {
	                    gl.uniform1i(u_first, layer === 0);
	                    gl.bindTexture(gl.TEXTURE_2D, grid.A.tex);
	                    gl.bindFramebuffer(gl.FRAMEBUFFER, grid.B.fbo);
	                    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
	                    grid.swap();
	                }
	                gl.disableVertexAttribArray(v_pos);
	            };
	        }();
	
	        var updateParticles = function () {
	            var prog = gl.createProgram();
	
	            var vs = getShader(__webpack_require__(30), gl.VERTEX_SHADER);
	            var fs = getShader(__webpack_require__(31), gl.FRAGMENT_SHADER);
	            addShaders(prog, [vs, fs]);
	
	            var u_gA = gl.getUniformLocation(prog, "u_gA");
	            var u_gOld = gl.getUniformLocation(prog, "u_gOld");
	            var u_particles = gl.getUniformLocation(prog, "u_particles");
	            var u_particleTexLength = gl.getUniformLocation(prog, "u_particleTexLength");
	            var u_gridTexLength = gl.getUniformLocation(prog, "u_gridTexLength");
	            var u_max = gl.getUniformLocation(prog, "u_max");
	
	            var u_min = gl.getUniformLocation(prog, "u_min");
	            var u_cellSize = gl.getUniformLocation(prog, "u_cellSize");
	            var u_count = gl.getUniformLocation(prog, "u_count");
	            var u_t = gl.getUniformLocation(prog, "u_t");
	            var u_smooth = gl.getUniformLocation(prog, "u_smooth");
	            var u_midpoint = gl.getUniformLocation(prog, "u_midpoint");
	
	            var v_id = gl.getAttribLocation(prog, "v_id");
	
	            var pointCount = 2 * particles.length;
	            var pointBuffer = gl.createBuffer();
	            gl.bindBuffer(gl.ARRAY_BUFFER, pointBuffer);
	            var data = new Float32Array(pointCount);
	            for (var i = 0; i < pointCount; ++i) {
	                data[i] = i;
	            }
	            gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
	            gl.bindBuffer(gl.ARRAY_BUFFER, null);
	
	            return function (t, smooth, midpoint) {
	                gl.useProgram(prog);
	
	                gl.bindFramebuffer(gl.FRAMEBUFFER, particles.B.fbo);
	                gl.viewport(0, 0, particles.textureLength, particles.textureLength);
	
	                gl.activeTexture(gl.TEXTURE0);
	                gl.bindTexture(gl.TEXTURE_2D, particles.A.tex);
	                gl.uniform1i(u_particles, 0);
	
	                gl.activeTexture(gl.TEXTURE1);
	                gl.bindTexture(gl.TEXTURE_2D, grid.A.tex);
	                gl.uniform1i(u_gA, 1);
	
	                gl.activeTexture(gl.TEXTURE2);
	                gl.bindTexture(gl.TEXTURE_2D, grid.old.tex);
	                gl.uniform1i(u_gOld, 2);
	
	                gl.uniform1f(u_smooth, smooth / 100);
	                gl.uniform1i(u_midpoint, midpoint);
	
	                gl.uniform1i(u_particleTexLength, particles.textureLength);
	                gl.uniform1i(u_gridTexLength, grid.textureLength);
	                gl.uniform3fv(u_min, grid.min);
	                gl.uniform3fv(u_max, grid.max);
	                gl.uniform3i(u_count, grid.count[0], grid.count[1], grid.count[2]);
	                gl.uniform1f(u_cellSize, grid.cellSize);
	                gl.uniform1f(u_t, t);
	
	                gl.bindBuffer(gl.ARRAY_BUFFER, pointBuffer);
	                gl.enableVertexAttribArray(v_id);
	                gl.vertexAttribPointer(v_id, 1, gl.FLOAT, false, 0, 0);
	
	                gl.drawArrays(gl.POINTS, 0, pointCount);
	
	                gl.disableVertexAttribArray(v_id);
	
	                gl.bindBuffer(gl.ARRAY_BUFFER, null);
	                gl.bindTexture(gl.TEXTURE_2D, null);
	                gl.bindFramebuffer(gl.FRAMEBUFFER, null);
	
	                particles.swap();
	            };
	        }();
	
	        return {
	            step: function step(t, settings) {
	                var midpoint = settings.midpoint !== false;
	                gl.clearColor(0, 0, 0, 0.0);
	                gl.disable(gl.DEPTH_TEST);
	
	                projectToGrid();
	
	                markCells();
	
	                // Extend both snapshots with the same face stencil. A particle
	                // can sample air up to two transverse cells from its own cell.
	                if (midpoint) extrapolateVelocity(2);
	                copyGrid();
	
	                gravityUpdate(t);
	
	                enforceBoundary();
	
	                pressureSolve(t, settings);
	
	                // Reserve two more layers for sampling the RK2 midpoint.
	                extrapolateVelocity(midpoint ? 4 : 1);
	
	                updateParticles(t, settings.smooth, midpoint);
	            },
	            shouldUpdate: false
	        };
	    }
	
	    return {
	        Sim: Sim
	    };
	};

/***/ }),
/* 7 */
/***/ (function(module, exports) {

	module.exports = "uniform vec3 u_min;\nuniform ivec3 u_count;\nuniform ivec3 u_goffset;\nuniform float u_cellSize;\nuniform int u_texLength;\nuniform int u_g;\n\nattribute float v_id;\nuniform sampler2D u_particles;\nuniform int u_particleTexLength;\nvarying vec2 contribution;\n\nivec3 toXYZ(int idx, ivec3 count) {\n    int z = idx / (count.x * count.y);\n    int y = (idx - z * (count.x * count.y)) / count.x;\n    int x = idx - y * count.x - z * (count.x * count.y);\n\n    return ivec3(x,y,z);\n}\n\nint toFlat(ivec3 idx, ivec3 count) {\n    return idx.x + idx.y * count.x + idx.z * count.x * count.y;\n}\n\nivec3 UVtoXYZ(vec2 uv, int texLength, ivec3 count) {\n    ivec2 pIdx = ivec2(floor(float(texLength) * uv));\n    int idx = pIdx.x + pIdx.y * texLength;\n    return toXYZ(idx, count);\n}\n\nvec2 XYZtoUV(ivec3 idx, int texLength, ivec3 count) {\n    int i = toFlat(idx, count);\n    int v = i / texLength;\n    int u = i - v * texLength;\n    return (vec2(u, v) + 0.5) / float(texLength);\n}\n\nvec4 gridAt(sampler2D grid, ivec3 idx, ivec3 count, int texLength) {\n    vec2 uv = XYZtoUV(idx, texLength, count);\n    \n    return texture2D(grid, uv);\n}\n\nfloat gridComponentAt(sampler2D grid, ivec3 idx, ivec3 count, int texLength, int c) {\n    vec2 uv = XYZtoUV(idx, texLength, count);\n    \n    if (c == 0) return texture2D(grid, uv)[0];\n    if (c == 1) return texture2D(grid, uv)[1];\n    if (c == 2) return texture2D(grid, uv)[2];\n    if (c == 3) return texture2D(grid, uv)[3];\n    return 0.0;\n}\n\nbool checkIdx(ivec3 idx, ivec3 count) {\n    return all(greaterThanEqual(idx, ivec3(0,0,0))) && all(lessThan(idx, count));\n}\n\nivec3 clampIdx(ivec3 idx, ivec3 low, ivec3 high) {\n    return ivec3(clamp(vec3(idx), vec3(low), vec3(high)));\n}\n\nvec3 fractionalIndexOf(vec3 pos, vec3 min, float cellSize) {\n    return (pos - min) / cellSize;\n}\n\nivec3 indexOf(vec3 pos, vec3 min, float cellSize) {\n    return ivec3(floor(fractionalIndexOf(pos, min, cellSize)));\n}\n\nvec3 positionOf(ivec3 idx, vec3 min, float cellSize) {\n    return vec3(idx)*cellSize + min;\n}\n\n// Scatter and gather must clamp to the same staggered face lattice.\nvec3 faceIndex(vec3 pos, vec3 min, vec3 offset, ivec3 count, float cellSize) {\n    vec3 fIdx = fractionalIndexOf(pos, min, cellSize) + offset;\n    return clamp(fIdx, vec3(0.0), vec3(count - 1) - ceil(abs(offset)));\n}\n\nvec4 gridInterpolate(sampler2D grid, vec3 pos, vec3 min, vec3 offset, ivec3 count, int texLength, float cellSize) {\n    \n    vec3 fIdx = faceIndex(pos, min, offset, count, cellSize);\n    vec3 l = floor(fIdx);\n    vec3 U = ceil(fIdx);\n\n    vec4 lll = gridAt(grid, ivec3(l.x, l.y, l.z), count, texLength);\n    vec4 llU = gridAt(grid, ivec3(l.x, l.y, U.z), count, texLength);\n    vec4 lUl = gridAt(grid, ivec3(l.x, U.y, l.z), count, texLength);\n    vec4 lUU = gridAt(grid, ivec3(l.x, U.y, U.z), count, texLength);\n    vec4 Ull = gridAt(grid, ivec3(U.x, l.y, l.z), count, texLength);\n    vec4 UlU = gridAt(grid, ivec3(U.x, l.y, U.z), count, texLength);\n    vec4 UUl = gridAt(grid, ivec3(U.x, U.y, l.z), count, texLength);\n    vec4 UUU = gridAt(grid, ivec3(U.x, U.y, U.z), count, texLength);\n\n    vec4 k1 = l.z == U.z ? lll : (U.z - fIdx.z) * lll + (fIdx.z - l.z) * llU;\n    vec4 k2 = l.z == U.z ? lUl : (U.z - fIdx.z) * lUl + (fIdx.z - l.z) * lUU;\n    vec4 k3 = l.z == U.z ? Ull : (U.z - fIdx.z) * Ull + (fIdx.z - l.z) * UlU;\n    vec4 k4 = l.z == U.z ? UUl : (U.z - fIdx.z) * UUl + (fIdx.z - l.z) * UUU;\n\n    vec4 j1 = l.y == U.y ? k1 : (U.y - fIdx.y) * k1 + (fIdx.y - l.y) * k2;\n    vec4 j2 = l.y == U.y ? k3 : (U.y - fIdx.y) * k3 + (fIdx.y - l.y) * k4;\n\n    return l.x == U.x ? j1 : (U.x - fIdx.x) * j1 + (fIdx.x - l.x) * j2;\n}\n\nfloat gridComponentInterpolate(sampler2D grid, vec3 pos, vec3 min, vec3 offset, ivec3 count, int texLength, float cellSize, int c) {\n    \n    vec3 fIdx = faceIndex(pos, min, offset, count, cellSize);\n    vec3 l = floor(fIdx);\n    vec3 U = ceil(fIdx);\n\n    float lll = gridComponentAt(grid, ivec3(l.x, l.y, l.z), count, texLength, c);\n    float llU = gridComponentAt(grid, ivec3(l.x, l.y, U.z), count, texLength, c);\n    float lUl = gridComponentAt(grid, ivec3(l.x, U.y, l.z), count, texLength, c);\n    float lUU = gridComponentAt(grid, ivec3(l.x, U.y, U.z), count, texLength, c);\n    float Ull = gridComponentAt(grid, ivec3(U.x, l.y, l.z), count, texLength, c);\n    float UlU = gridComponentAt(grid, ivec3(U.x, l.y, U.z), count, texLength, c);\n    float UUl = gridComponentAt(grid, ivec3(U.x, U.y, l.z), count, texLength, c);\n    float UUU = gridComponentAt(grid, ivec3(U.x, U.y, U.z), count, texLength, c);\n\n    float k1 = l.z == U.z ? lll : (U.z - fIdx.z) * lll + (fIdx.z - l.z) * llU;\n    float k2 = l.z == U.z ? lUl : (U.z - fIdx.z) * lUl + (fIdx.z - l.z) * lUU;\n    float k3 = l.z == U.z ? Ull : (U.z - fIdx.z) * Ull + (fIdx.z - l.z) * UlU;\n    float k4 = l.z == U.z ? UUl : (U.z - fIdx.z) * UUl + (fIdx.z - l.z) * UUU;\n\n    float j1 = l.y == U.y ? k1 : (U.y - fIdx.y) * k1 + (fIdx.y - l.y) * k2;\n    float j2 = l.y == U.y ? k3 : (U.y - fIdx.y) * k3 + (fIdx.y - l.y) * k4;\n\n    return l.x == U.x ? j1 : (U.x - fIdx.x) * j1 + (fIdx.x - l.x) * j2;\n}\n\nvoid main() {\n    int pixel = int(v_id) * 2;\n    int row = pixel / u_particleTexLength;\n    vec2 uv = (vec2(pixel - row * u_particleTexLength, row) + 0.5) / float(u_particleTexLength);\n    vec3 pos = texture2D(u_particles, uv).rgb;\n    vec3 axis = u_g == 0 ? vec3(1,0,0) : (u_g == 1 ? vec3(0,1,0) : vec3(0,0,1));\n    vec3 offset = 0.5 * (1.0 - axis);\n\n    // Deposit at the eight corners used by trilinear interpolation.\n    vec3 face = faceIndex(pos, u_min, -offset, u_count, u_cellSize);\n    ivec3 idx = ivec3(floor(face)) + u_goffset;\n    vec3 weights = 1.0 - abs(face - vec3(idx));\n    float weight = weights.x * weights.y * weights.z;\n    gl_PointSize = 1.0;\n    if (weight <= 0.0 || !checkIdx(idx, u_count - 1 + ivec3(axis))) {\n        gl_Position = vec4(2,2,0,1);\n        return;\n    }\n\n    // Position and velocity occupy adjacent texels in an even-width texture.\n    vec3 velocity = texture2D(u_particles, uv + vec2(1.0 / float(u_particleTexLength), 0)).rgb;\n    contribution = vec2(weight * dot(velocity, axis), weight);\n    gl_Position = vec4(XYZtoUV(idx, u_texLength, u_count) * 2.0 - 1.0, 0.0, 1.0);\n}\n"

/***/ }),
/* 8 */
/***/ (function(module, exports) {

	module.exports = "precision highp float;\n\nvarying vec2 contribution;\n\nvoid main() {\n    gl_FragColor = vec4(contribution, 0.0, 0.0);\n}\n"

/***/ }),
/* 9 */
/***/ (function(module, exports) {

	module.exports = "\nattribute vec2 v_pos;\n\nvarying vec2 f_uv;\n\n void main() {\n     f_uv = v_pos * 0.5 + 0.5;\n     gl_Position = vec4(v_pos, 0.0, 1.0);\n }"

/***/ }),
/* 10 */
/***/ (function(module, exports) {

	module.exports = "precision highp float;\n\nuniform sampler2D u_sumX;\nuniform sampler2D u_sumY;\nuniform sampler2D u_sumZ;\nvarying vec2 f_uv;\n\nfloat average(vec2 sums) {\n    return sums.y > 0.0 ? sums.x / sums.y : 0.0;\n}\n\nvoid main() {\n    gl_FragColor = vec4(average(texture2D(u_sumX, f_uv).rg),\n                        average(texture2D(u_sumY, f_uv).rg),\n                        average(texture2D(u_sumZ, f_uv).rg), 0.0);\n}\n"

/***/ }),
/* 11 */
/***/ (function(module, exports) {

	module.exports = "\nprecision highp float;\n\nuniform sampler2D u_grid;\n\nvarying vec2 f_uv;\n\nvoid main() {\n    gl_FragColor = texture2D(u_grid, f_uv);\n}"

/***/ }),
/* 12 */
/***/ (function(module, exports) {

	module.exports = "\nprecision highp float;\n\nuniform sampler2D gU_old;\nuniform float u_t;\n\nuniform sampler2D u_types;\nuniform int u_texLength;\nuniform ivec3 u_count;\n\nvarying vec2 f_uv;\n\nivec3 toXYZ(int idx, ivec3 count) {\n    int z = idx / (count.x * count.y);\n    int y = (idx - z * (count.x * count.y)) / count.x;\n    int x = idx - y * count.x - z * (count.x * count.y);\n\n    return ivec3(x,y,z);\n}\n\nint toFlat(ivec3 idx, ivec3 count) {\n    return idx.x + idx.y * count.x + idx.z * count.x * count.y;\n}\n\nivec3 UVtoXYZ(vec2 uv, int texLength, ivec3 count) {\n    ivec2 pIdx = ivec2(floor(float(texLength) * uv));\n    int idx = pIdx.x + pIdx.y * texLength;\n    return toXYZ(idx, count);\n}\n\nvec2 XYZtoUV(ivec3 idx, int texLength, ivec3 count) {\n    int i = toFlat(idx, count);\n    int v = i / texLength;\n    int u = i - v * texLength;\n    return (vec2(u, v) + 0.5) / float(texLength);\n}\n\nvec4 gridAt(sampler2D grid, ivec3 idx, ivec3 count, int texLength) {\n    vec2 uv = XYZtoUV(idx, texLength, count);\n    \n    return texture2D(grid, uv);\n}\n\nfloat gridComponentAt(sampler2D grid, ivec3 idx, ivec3 count, int texLength, int c) {\n    vec2 uv = XYZtoUV(idx, texLength, count);\n    \n    if (c == 0) return texture2D(grid, uv)[0];\n    if (c == 1) return texture2D(grid, uv)[1];\n    if (c == 2) return texture2D(grid, uv)[2];\n    if (c == 3) return texture2D(grid, uv)[3];\n    return 0.0;\n}\n\nbool checkIdx(ivec3 idx, ivec3 count) {\n    return all(greaterThanEqual(idx, ivec3(0,0,0))) && all(lessThan(idx, count));\n}\n\nivec3 clampIdx(ivec3 idx, ivec3 low, ivec3 high) {\n    return ivec3(clamp(vec3(idx), vec3(low), vec3(high)));\n}\n\nvec3 fractionalIndexOf(vec3 pos, vec3 min, float cellSize) {\n    return (pos - min) / cellSize;\n}\n\nivec3 indexOf(vec3 pos, vec3 min, float cellSize) {\n    return ivec3(floor(fractionalIndexOf(pos, min, cellSize)));\n}\n\nvec3 positionOf(ivec3 idx, vec3 min, float cellSize) {\n    return vec3(idx)*cellSize + min;\n}\n\n// Scatter and gather must clamp to the same staggered face lattice.\nvec3 faceIndex(vec3 pos, vec3 min, vec3 offset, ivec3 count, float cellSize) {\n    vec3 fIdx = fractionalIndexOf(pos, min, cellSize) + offset;\n    return clamp(fIdx, vec3(0.0), vec3(count - 1) - ceil(abs(offset)));\n}\n\nvec4 gridInterpolate(sampler2D grid, vec3 pos, vec3 min, vec3 offset, ivec3 count, int texLength, float cellSize) {\n    \n    vec3 fIdx = faceIndex(pos, min, offset, count, cellSize);\n    vec3 l = floor(fIdx);\n    vec3 U = ceil(fIdx);\n\n    vec4 lll = gridAt(grid, ivec3(l.x, l.y, l.z), count, texLength);\n    vec4 llU = gridAt(grid, ivec3(l.x, l.y, U.z), count, texLength);\n    vec4 lUl = gridAt(grid, ivec3(l.x, U.y, l.z), count, texLength);\n    vec4 lUU = gridAt(grid, ivec3(l.x, U.y, U.z), count, texLength);\n    vec4 Ull = gridAt(grid, ivec3(U.x, l.y, l.z), count, texLength);\n    vec4 UlU = gridAt(grid, ivec3(U.x, l.y, U.z), count, texLength);\n    vec4 UUl = gridAt(grid, ivec3(U.x, U.y, l.z), count, texLength);\n    vec4 UUU = gridAt(grid, ivec3(U.x, U.y, U.z), count, texLength);\n\n    vec4 k1 = l.z == U.z ? lll : (U.z - fIdx.z) * lll + (fIdx.z - l.z) * llU;\n    vec4 k2 = l.z == U.z ? lUl : (U.z - fIdx.z) * lUl + (fIdx.z - l.z) * lUU;\n    vec4 k3 = l.z == U.z ? Ull : (U.z - fIdx.z) * Ull + (fIdx.z - l.z) * UlU;\n    vec4 k4 = l.z == U.z ? UUl : (U.z - fIdx.z) * UUl + (fIdx.z - l.z) * UUU;\n\n    vec4 j1 = l.y == U.y ? k1 : (U.y - fIdx.y) * k1 + (fIdx.y - l.y) * k2;\n    vec4 j2 = l.y == U.y ? k3 : (U.y - fIdx.y) * k3 + (fIdx.y - l.y) * k4;\n\n    return l.x == U.x ? j1 : (U.x - fIdx.x) * j1 + (fIdx.x - l.x) * j2;\n}\n\nfloat gridComponentInterpolate(sampler2D grid, vec3 pos, vec3 min, vec3 offset, ivec3 count, int texLength, float cellSize, int c) {\n    \n    vec3 fIdx = faceIndex(pos, min, offset, count, cellSize);\n    vec3 l = floor(fIdx);\n    vec3 U = ceil(fIdx);\n\n    float lll = gridComponentAt(grid, ivec3(l.x, l.y, l.z), count, texLength, c);\n    float llU = gridComponentAt(grid, ivec3(l.x, l.y, U.z), count, texLength, c);\n    float lUl = gridComponentAt(grid, ivec3(l.x, U.y, l.z), count, texLength, c);\n    float lUU = gridComponentAt(grid, ivec3(l.x, U.y, U.z), count, texLength, c);\n    float Ull = gridComponentAt(grid, ivec3(U.x, l.y, l.z), count, texLength, c);\n    float UlU = gridComponentAt(grid, ivec3(U.x, l.y, U.z), count, texLength, c);\n    float UUl = gridComponentAt(grid, ivec3(U.x, U.y, l.z), count, texLength, c);\n    float UUU = gridComponentAt(grid, ivec3(U.x, U.y, U.z), count, texLength, c);\n\n    float k1 = l.z == U.z ? lll : (U.z - fIdx.z) * lll + (fIdx.z - l.z) * llU;\n    float k2 = l.z == U.z ? lUl : (U.z - fIdx.z) * lUl + (fIdx.z - l.z) * lUU;\n    float k3 = l.z == U.z ? Ull : (U.z - fIdx.z) * Ull + (fIdx.z - l.z) * UlU;\n    float k4 = l.z == U.z ? UUl : (U.z - fIdx.z) * UUl + (fIdx.z - l.z) * UUU;\n\n    float j1 = l.y == U.y ? k1 : (U.y - fIdx.y) * k1 + (fIdx.y - l.y) * k2;\n    float j2 = l.y == U.y ? k3 : (U.y - fIdx.y) * k3 + (fIdx.y - l.y) * k4;\n\n    return l.x == U.x ? j1 : (U.x - fIdx.x) * j1 + (fIdx.x - l.x) * j2;\n}\n\nvoid main() {\n\n    ivec3 idx = UVtoXYZ(f_uv, u_texLength, u_count);\n\n    // if (!checkIdx(idx, u_count)) {\n    //     discard;\n    // }\n    vec4 col = texture2D(gU_old, f_uv);\n\n    for (int i = -1; i <= 1; ++i) {\n        for (int j = -1; j <= 1; ++j) {\n            for (int k = -1; k <= 1; ++k) {\n                if (checkIdx(idx + ivec3(i,j,k), u_count - 1) && gridComponentAt(u_types, idx + ivec3(i,j,k), u_count, u_texLength, 0) == 1.0) {\n                    \n                    col.g -= 9.81 * u_t;// / 10.0;\n                    gl_FragColor = vec4(col.rgb, 1.0);\n                    return;\n                }\n            }\n        }  \n    }\n    // discard;\n    // col.g -= 9.81 * u_t;\n    gl_FragColor = col;\n}"

/***/ }),
/* 13 */
/***/ (function(module, exports) {

	module.exports = "uniform vec3 u_min;\nuniform ivec3 u_count;\nuniform float u_cellSize;\nuniform int u_texLength;\nattribute float v_id;\nuniform sampler2D u_particles;\nuniform int u_particleTexLength;\nvarying float type;\n\nivec3 toXYZ(int idx, ivec3 count) {\n    int z = idx / (count.x * count.y);\n    int y = (idx - z * (count.x * count.y)) / count.x;\n    int x = idx - y * count.x - z * (count.x * count.y);\n\n    return ivec3(x,y,z);\n}\n\nint toFlat(ivec3 idx, ivec3 count) {\n    return idx.x + idx.y * count.x + idx.z * count.x * count.y;\n}\n\nivec3 UVtoXYZ(vec2 uv, int texLength, ivec3 count) {\n    ivec2 pIdx = ivec2(floor(float(texLength) * uv));\n    int idx = pIdx.x + pIdx.y * texLength;\n    return toXYZ(idx, count);\n}\n\nvec2 XYZtoUV(ivec3 idx, int texLength, ivec3 count) {\n    int i = toFlat(idx, count);\n    int v = i / texLength;\n    int u = i - v * texLength;\n    return (vec2(u, v) + 0.5) / float(texLength);\n}\n\nvec4 gridAt(sampler2D grid, ivec3 idx, ivec3 count, int texLength) {\n    vec2 uv = XYZtoUV(idx, texLength, count);\n    \n    return texture2D(grid, uv);\n}\n\nfloat gridComponentAt(sampler2D grid, ivec3 idx, ivec3 count, int texLength, int c) {\n    vec2 uv = XYZtoUV(idx, texLength, count);\n    \n    if (c == 0) return texture2D(grid, uv)[0];\n    if (c == 1) return texture2D(grid, uv)[1];\n    if (c == 2) return texture2D(grid, uv)[2];\n    if (c == 3) return texture2D(grid, uv)[3];\n    return 0.0;\n}\n\nbool checkIdx(ivec3 idx, ivec3 count) {\n    return all(greaterThanEqual(idx, ivec3(0,0,0))) && all(lessThan(idx, count));\n}\n\nivec3 clampIdx(ivec3 idx, ivec3 low, ivec3 high) {\n    return ivec3(clamp(vec3(idx), vec3(low), vec3(high)));\n}\n\nvec3 fractionalIndexOf(vec3 pos, vec3 min, float cellSize) {\n    return (pos - min) / cellSize;\n}\n\nivec3 indexOf(vec3 pos, vec3 min, float cellSize) {\n    return ivec3(floor(fractionalIndexOf(pos, min, cellSize)));\n}\n\nvec3 positionOf(ivec3 idx, vec3 min, float cellSize) {\n    return vec3(idx)*cellSize + min;\n}\n\n// Scatter and gather must clamp to the same staggered face lattice.\nvec3 faceIndex(vec3 pos, vec3 min, vec3 offset, ivec3 count, float cellSize) {\n    vec3 fIdx = fractionalIndexOf(pos, min, cellSize) + offset;\n    return clamp(fIdx, vec3(0.0), vec3(count - 1) - ceil(abs(offset)));\n}\n\nvec4 gridInterpolate(sampler2D grid, vec3 pos, vec3 min, vec3 offset, ivec3 count, int texLength, float cellSize) {\n    \n    vec3 fIdx = faceIndex(pos, min, offset, count, cellSize);\n    vec3 l = floor(fIdx);\n    vec3 U = ceil(fIdx);\n\n    vec4 lll = gridAt(grid, ivec3(l.x, l.y, l.z), count, texLength);\n    vec4 llU = gridAt(grid, ivec3(l.x, l.y, U.z), count, texLength);\n    vec4 lUl = gridAt(grid, ivec3(l.x, U.y, l.z), count, texLength);\n    vec4 lUU = gridAt(grid, ivec3(l.x, U.y, U.z), count, texLength);\n    vec4 Ull = gridAt(grid, ivec3(U.x, l.y, l.z), count, texLength);\n    vec4 UlU = gridAt(grid, ivec3(U.x, l.y, U.z), count, texLength);\n    vec4 UUl = gridAt(grid, ivec3(U.x, U.y, l.z), count, texLength);\n    vec4 UUU = gridAt(grid, ivec3(U.x, U.y, U.z), count, texLength);\n\n    vec4 k1 = l.z == U.z ? lll : (U.z - fIdx.z) * lll + (fIdx.z - l.z) * llU;\n    vec4 k2 = l.z == U.z ? lUl : (U.z - fIdx.z) * lUl + (fIdx.z - l.z) * lUU;\n    vec4 k3 = l.z == U.z ? Ull : (U.z - fIdx.z) * Ull + (fIdx.z - l.z) * UlU;\n    vec4 k4 = l.z == U.z ? UUl : (U.z - fIdx.z) * UUl + (fIdx.z - l.z) * UUU;\n\n    vec4 j1 = l.y == U.y ? k1 : (U.y - fIdx.y) * k1 + (fIdx.y - l.y) * k2;\n    vec4 j2 = l.y == U.y ? k3 : (U.y - fIdx.y) * k3 + (fIdx.y - l.y) * k4;\n\n    return l.x == U.x ? j1 : (U.x - fIdx.x) * j1 + (fIdx.x - l.x) * j2;\n}\n\nfloat gridComponentInterpolate(sampler2D grid, vec3 pos, vec3 min, vec3 offset, ivec3 count, int texLength, float cellSize, int c) {\n    \n    vec3 fIdx = faceIndex(pos, min, offset, count, cellSize);\n    vec3 l = floor(fIdx);\n    vec3 U = ceil(fIdx);\n\n    float lll = gridComponentAt(grid, ivec3(l.x, l.y, l.z), count, texLength, c);\n    float llU = gridComponentAt(grid, ivec3(l.x, l.y, U.z), count, texLength, c);\n    float lUl = gridComponentAt(grid, ivec3(l.x, U.y, l.z), count, texLength, c);\n    float lUU = gridComponentAt(grid, ivec3(l.x, U.y, U.z), count, texLength, c);\n    float Ull = gridComponentAt(grid, ivec3(U.x, l.y, l.z), count, texLength, c);\n    float UlU = gridComponentAt(grid, ivec3(U.x, l.y, U.z), count, texLength, c);\n    float UUl = gridComponentAt(grid, ivec3(U.x, U.y, l.z), count, texLength, c);\n    float UUU = gridComponentAt(grid, ivec3(U.x, U.y, U.z), count, texLength, c);\n\n    float k1 = l.z == U.z ? lll : (U.z - fIdx.z) * lll + (fIdx.z - l.z) * llU;\n    float k2 = l.z == U.z ? lUl : (U.z - fIdx.z) * lUl + (fIdx.z - l.z) * lUU;\n    float k3 = l.z == U.z ? Ull : (U.z - fIdx.z) * Ull + (fIdx.z - l.z) * UlU;\n    float k4 = l.z == U.z ? UUl : (U.z - fIdx.z) * UUl + (fIdx.z - l.z) * UUU;\n\n    float j1 = l.y == U.y ? k1 : (U.y - fIdx.y) * k1 + (fIdx.y - l.y) * k2;\n    float j2 = l.y == U.y ? k3 : (U.y - fIdx.y) * k3 + (fIdx.y - l.y) * k4;\n\n    return l.x == U.x ? j1 : (U.x - fIdx.x) * j1 + (fIdx.x - l.x) * j2;\n}\n\nvoid main() {\n    int pixel = 2 * int(v_id);\n    int row = pixel / u_particleTexLength;\n    vec2 uv = (vec2(pixel - row * u_particleTexLength, row) + 0.5) / float(u_particleTexLength);\n    vec3 pos = texture2D(u_particles, uv).rgb;\n    ivec3 idx = clampIdx(indexOf(pos, u_min, u_cellSize), ivec3(0), u_count - 2);\n\n    type = 1.0;\n    gl_PointSize = 1.0;\n    gl_Position = vec4(XYZtoUV(idx, u_texLength, u_count) * 2.0 - 1.0, 0.0, 1.0);\n}\n"

/***/ }),
/* 14 */
/***/ (function(module, exports) {

	module.exports = "\nprecision highp float;\n\nvarying float type;\n\nvoid main() {\n    gl_FragColor = vec4(type, type, type, type);\n}"

/***/ }),
/* 15 */
/***/ (function(module, exports) {

	module.exports = "precision highp float;\n\nuniform sampler2D u_grid;\nuniform sampler2D u_types;\nuniform int u_texLength;\nuniform ivec3 u_count;\nvarying vec2 f_uv;\n\nivec3 toXYZ(int idx, ivec3 count) {\n    int z = idx / (count.x * count.y);\n    int y = (idx - z * (count.x * count.y)) / count.x;\n    int x = idx - y * count.x - z * (count.x * count.y);\n\n    return ivec3(x,y,z);\n}\n\nint toFlat(ivec3 idx, ivec3 count) {\n    return idx.x + idx.y * count.x + idx.z * count.x * count.y;\n}\n\nivec3 UVtoXYZ(vec2 uv, int texLength, ivec3 count) {\n    ivec2 pIdx = ivec2(floor(float(texLength) * uv));\n    int idx = pIdx.x + pIdx.y * texLength;\n    return toXYZ(idx, count);\n}\n\nvec2 XYZtoUV(ivec3 idx, int texLength, ivec3 count) {\n    int i = toFlat(idx, count);\n    int v = i / texLength;\n    int u = i - v * texLength;\n    return (vec2(u, v) + 0.5) / float(texLength);\n}\n\nvec4 gridAt(sampler2D grid, ivec3 idx, ivec3 count, int texLength) {\n    vec2 uv = XYZtoUV(idx, texLength, count);\n    \n    return texture2D(grid, uv);\n}\n\nfloat gridComponentAt(sampler2D grid, ivec3 idx, ivec3 count, int texLength, int c) {\n    vec2 uv = XYZtoUV(idx, texLength, count);\n    \n    if (c == 0) return texture2D(grid, uv)[0];\n    if (c == 1) return texture2D(grid, uv)[1];\n    if (c == 2) return texture2D(grid, uv)[2];\n    if (c == 3) return texture2D(grid, uv)[3];\n    return 0.0;\n}\n\nbool checkIdx(ivec3 idx, ivec3 count) {\n    return all(greaterThanEqual(idx, ivec3(0,0,0))) && all(lessThan(idx, count));\n}\n\nivec3 clampIdx(ivec3 idx, ivec3 low, ivec3 high) {\n    return ivec3(clamp(vec3(idx), vec3(low), vec3(high)));\n}\n\nvec3 fractionalIndexOf(vec3 pos, vec3 min, float cellSize) {\n    return (pos - min) / cellSize;\n}\n\nivec3 indexOf(vec3 pos, vec3 min, float cellSize) {\n    return ivec3(floor(fractionalIndexOf(pos, min, cellSize)));\n}\n\nvec3 positionOf(ivec3 idx, vec3 min, float cellSize) {\n    return vec3(idx)*cellSize + min;\n}\n\n// Scatter and gather must clamp to the same staggered face lattice.\nvec3 faceIndex(vec3 pos, vec3 min, vec3 offset, ivec3 count, float cellSize) {\n    vec3 fIdx = fractionalIndexOf(pos, min, cellSize) + offset;\n    return clamp(fIdx, vec3(0.0), vec3(count - 1) - ceil(abs(offset)));\n}\n\nvec4 gridInterpolate(sampler2D grid, vec3 pos, vec3 min, vec3 offset, ivec3 count, int texLength, float cellSize) {\n    \n    vec3 fIdx = faceIndex(pos, min, offset, count, cellSize);\n    vec3 l = floor(fIdx);\n    vec3 U = ceil(fIdx);\n\n    vec4 lll = gridAt(grid, ivec3(l.x, l.y, l.z), count, texLength);\n    vec4 llU = gridAt(grid, ivec3(l.x, l.y, U.z), count, texLength);\n    vec4 lUl = gridAt(grid, ivec3(l.x, U.y, l.z), count, texLength);\n    vec4 lUU = gridAt(grid, ivec3(l.x, U.y, U.z), count, texLength);\n    vec4 Ull = gridAt(grid, ivec3(U.x, l.y, l.z), count, texLength);\n    vec4 UlU = gridAt(grid, ivec3(U.x, l.y, U.z), count, texLength);\n    vec4 UUl = gridAt(grid, ivec3(U.x, U.y, l.z), count, texLength);\n    vec4 UUU = gridAt(grid, ivec3(U.x, U.y, U.z), count, texLength);\n\n    vec4 k1 = l.z == U.z ? lll : (U.z - fIdx.z) * lll + (fIdx.z - l.z) * llU;\n    vec4 k2 = l.z == U.z ? lUl : (U.z - fIdx.z) * lUl + (fIdx.z - l.z) * lUU;\n    vec4 k3 = l.z == U.z ? Ull : (U.z - fIdx.z) * Ull + (fIdx.z - l.z) * UlU;\n    vec4 k4 = l.z == U.z ? UUl : (U.z - fIdx.z) * UUl + (fIdx.z - l.z) * UUU;\n\n    vec4 j1 = l.y == U.y ? k1 : (U.y - fIdx.y) * k1 + (fIdx.y - l.y) * k2;\n    vec4 j2 = l.y == U.y ? k3 : (U.y - fIdx.y) * k3 + (fIdx.y - l.y) * k4;\n\n    return l.x == U.x ? j1 : (U.x - fIdx.x) * j1 + (fIdx.x - l.x) * j2;\n}\n\nfloat gridComponentInterpolate(sampler2D grid, vec3 pos, vec3 min, vec3 offset, ivec3 count, int texLength, float cellSize, int c) {\n    \n    vec3 fIdx = faceIndex(pos, min, offset, count, cellSize);\n    vec3 l = floor(fIdx);\n    vec3 U = ceil(fIdx);\n\n    float lll = gridComponentAt(grid, ivec3(l.x, l.y, l.z), count, texLength, c);\n    float llU = gridComponentAt(grid, ivec3(l.x, l.y, U.z), count, texLength, c);\n    float lUl = gridComponentAt(grid, ivec3(l.x, U.y, l.z), count, texLength, c);\n    float lUU = gridComponentAt(grid, ivec3(l.x, U.y, U.z), count, texLength, c);\n    float Ull = gridComponentAt(grid, ivec3(U.x, l.y, l.z), count, texLength, c);\n    float UlU = gridComponentAt(grid, ivec3(U.x, l.y, U.z), count, texLength, c);\n    float UUl = gridComponentAt(grid, ivec3(U.x, U.y, l.z), count, texLength, c);\n    float UUU = gridComponentAt(grid, ivec3(U.x, U.y, U.z), count, texLength, c);\n\n    float k1 = l.z == U.z ? lll : (U.z - fIdx.z) * lll + (fIdx.z - l.z) * llU;\n    float k2 = l.z == U.z ? lUl : (U.z - fIdx.z) * lUl + (fIdx.z - l.z) * lUU;\n    float k3 = l.z == U.z ? Ull : (U.z - fIdx.z) * Ull + (fIdx.z - l.z) * UlU;\n    float k4 = l.z == U.z ? UUl : (U.z - fIdx.z) * UUl + (fIdx.z - l.z) * UUU;\n\n    float j1 = l.y == U.y ? k1 : (U.y - fIdx.y) * k1 + (fIdx.y - l.y) * k2;\n    float j2 = l.y == U.y ? k3 : (U.y - fIdx.y) * k3 + (fIdx.y - l.y) * k4;\n\n    return l.x == U.x ? j1 : (U.x - fIdx.x) * j1 + (fIdx.x - l.x) * j2;\n}\n\nbool blocked(ivec3 cell) {\n    return !checkIdx(cell, u_count - 1) || gridAt(u_types, cell, u_count, u_texLength).r == 2.0;\n}\n\nvoid main() {\n    ivec3 idx = UVtoXYZ(f_uv, u_texLength, u_count);\n    vec4 velocity = texture2D(u_grid, f_uv);\n    // Either side of a stationary wall fixes the normal velocity to zero.\n    if (blocked(idx)) {\n        velocity.xyz = vec3(0.0);\n    } else {\n        if (blocked(idx - ivec3(1,0,0))) velocity.x = 0.0;\n        if (blocked(idx - ivec3(0,1,0))) velocity.y = 0.0;\n        if (blocked(idx - ivec3(0,0,1))) velocity.z = 0.0;\n    }\n    gl_FragColor = velocity;\n}\n"

/***/ }),
/* 16 */
/***/ (function(module, exports) {

	module.exports = "precision highp float;\n\nuniform sampler2D u_input;\nuniform float u_inputSize;\nuniform float u_outputSize;\nuniform int u_product;\nvarying vec2 f_uv;\n\n// Sum 8x8 tiles into successively smaller 32-bit textures. The first\n// level forms the dot product from PCG channels (p, r, z or As, s).\n// Inactive rows and texture padding are zeroed by the pressure passes.\nvoid main() {\n    vec2 start = 8.0 * floor(f_uv * u_outputSize);\n    float sum = 0.0;\n    for (int y = 0; y < 8; ++y) {\n        for (int x = 0; x < 8; ++x) {\n            vec2 pos = start + vec2(x, y);\n            if (pos.x < u_inputSize && pos.y < u_inputSize) {\n                vec4 v = texture2D(u_input, (pos + 0.5) / u_inputSize);\n                if (u_product == 1) sum += v.y * v.y;\n                else if (u_product == 2) sum += v.y * v.z;\n                else if (u_product == 3) sum += v.w * v.z;\n                else sum += v.x;\n            }\n        }\n    }\n    gl_FragColor = vec4(sum, 0.0, 0.0, 0.0);\n}\n"

/***/ }),
/* 17 */
/***/ (function(module, exports) {

	module.exports = "\nprecision highp float;\n\nuniform ivec3 u_count;\nuniform sampler2D u_types;\nuniform int u_texLength;\n\nvarying vec2 f_uv;\n\nivec3 toXYZ(int idx, ivec3 count) {\n    int z = idx / (count.x * count.y);\n    int y = (idx - z * (count.x * count.y)) / count.x;\n    int x = idx - y * count.x - z * (count.x * count.y);\n\n    return ivec3(x,y,z);\n}\n\nint toFlat(ivec3 idx, ivec3 count) {\n    return idx.x + idx.y * count.x + idx.z * count.x * count.y;\n}\n\nivec3 UVtoXYZ(vec2 uv, int texLength, ivec3 count) {\n    ivec2 pIdx = ivec2(floor(float(texLength) * uv));\n    int idx = pIdx.x + pIdx.y * texLength;\n    return toXYZ(idx, count);\n}\n\nvec2 XYZtoUV(ivec3 idx, int texLength, ivec3 count) {\n    int i = toFlat(idx, count);\n    int v = i / texLength;\n    int u = i - v * texLength;\n    return (vec2(u, v) + 0.5) / float(texLength);\n}\n\nvec4 gridAt(sampler2D grid, ivec3 idx, ivec3 count, int texLength) {\n    vec2 uv = XYZtoUV(idx, texLength, count);\n    \n    return texture2D(grid, uv);\n}\n\nfloat gridComponentAt(sampler2D grid, ivec3 idx, ivec3 count, int texLength, int c) {\n    vec2 uv = XYZtoUV(idx, texLength, count);\n    \n    if (c == 0) return texture2D(grid, uv)[0];\n    if (c == 1) return texture2D(grid, uv)[1];\n    if (c == 2) return texture2D(grid, uv)[2];\n    if (c == 3) return texture2D(grid, uv)[3];\n    return 0.0;\n}\n\nbool checkIdx(ivec3 idx, ivec3 count) {\n    return all(greaterThanEqual(idx, ivec3(0,0,0))) && all(lessThan(idx, count));\n}\n\nivec3 clampIdx(ivec3 idx, ivec3 low, ivec3 high) {\n    return ivec3(clamp(vec3(idx), vec3(low), vec3(high)));\n}\n\nvec3 fractionalIndexOf(vec3 pos, vec3 min, float cellSize) {\n    return (pos - min) / cellSize;\n}\n\nivec3 indexOf(vec3 pos, vec3 min, float cellSize) {\n    return ivec3(floor(fractionalIndexOf(pos, min, cellSize)));\n}\n\nvec3 positionOf(ivec3 idx, vec3 min, float cellSize) {\n    return vec3(idx)*cellSize + min;\n}\n\n// Scatter and gather must clamp to the same staggered face lattice.\nvec3 faceIndex(vec3 pos, vec3 min, vec3 offset, ivec3 count, float cellSize) {\n    vec3 fIdx = fractionalIndexOf(pos, min, cellSize) + offset;\n    return clamp(fIdx, vec3(0.0), vec3(count - 1) - ceil(abs(offset)));\n}\n\nvec4 gridInterpolate(sampler2D grid, vec3 pos, vec3 min, vec3 offset, ivec3 count, int texLength, float cellSize) {\n    \n    vec3 fIdx = faceIndex(pos, min, offset, count, cellSize);\n    vec3 l = floor(fIdx);\n    vec3 U = ceil(fIdx);\n\n    vec4 lll = gridAt(grid, ivec3(l.x, l.y, l.z), count, texLength);\n    vec4 llU = gridAt(grid, ivec3(l.x, l.y, U.z), count, texLength);\n    vec4 lUl = gridAt(grid, ivec3(l.x, U.y, l.z), count, texLength);\n    vec4 lUU = gridAt(grid, ivec3(l.x, U.y, U.z), count, texLength);\n    vec4 Ull = gridAt(grid, ivec3(U.x, l.y, l.z), count, texLength);\n    vec4 UlU = gridAt(grid, ivec3(U.x, l.y, U.z), count, texLength);\n    vec4 UUl = gridAt(grid, ivec3(U.x, U.y, l.z), count, texLength);\n    vec4 UUU = gridAt(grid, ivec3(U.x, U.y, U.z), count, texLength);\n\n    vec4 k1 = l.z == U.z ? lll : (U.z - fIdx.z) * lll + (fIdx.z - l.z) * llU;\n    vec4 k2 = l.z == U.z ? lUl : (U.z - fIdx.z) * lUl + (fIdx.z - l.z) * lUU;\n    vec4 k3 = l.z == U.z ? Ull : (U.z - fIdx.z) * Ull + (fIdx.z - l.z) * UlU;\n    vec4 k4 = l.z == U.z ? UUl : (U.z - fIdx.z) * UUl + (fIdx.z - l.z) * UUU;\n\n    vec4 j1 = l.y == U.y ? k1 : (U.y - fIdx.y) * k1 + (fIdx.y - l.y) * k2;\n    vec4 j2 = l.y == U.y ? k3 : (U.y - fIdx.y) * k3 + (fIdx.y - l.y) * k4;\n\n    return l.x == U.x ? j1 : (U.x - fIdx.x) * j1 + (fIdx.x - l.x) * j2;\n}\n\nfloat gridComponentInterpolate(sampler2D grid, vec3 pos, vec3 min, vec3 offset, ivec3 count, int texLength, float cellSize, int c) {\n    \n    vec3 fIdx = faceIndex(pos, min, offset, count, cellSize);\n    vec3 l = floor(fIdx);\n    vec3 U = ceil(fIdx);\n\n    float lll = gridComponentAt(grid, ivec3(l.x, l.y, l.z), count, texLength, c);\n    float llU = gridComponentAt(grid, ivec3(l.x, l.y, U.z), count, texLength, c);\n    float lUl = gridComponentAt(grid, ivec3(l.x, U.y, l.z), count, texLength, c);\n    float lUU = gridComponentAt(grid, ivec3(l.x, U.y, U.z), count, texLength, c);\n    float Ull = gridComponentAt(grid, ivec3(U.x, l.y, l.z), count, texLength, c);\n    float UlU = gridComponentAt(grid, ivec3(U.x, l.y, U.z), count, texLength, c);\n    float UUl = gridComponentAt(grid, ivec3(U.x, U.y, l.z), count, texLength, c);\n    float UUU = gridComponentAt(grid, ivec3(U.x, U.y, U.z), count, texLength, c);\n\n    float k1 = l.z == U.z ? lll : (U.z - fIdx.z) * lll + (fIdx.z - l.z) * llU;\n    float k2 = l.z == U.z ? lUl : (U.z - fIdx.z) * lUl + (fIdx.z - l.z) * lUU;\n    float k3 = l.z == U.z ? Ull : (U.z - fIdx.z) * Ull + (fIdx.z - l.z) * UlU;\n    float k4 = l.z == U.z ? UUl : (U.z - fIdx.z) * UUl + (fIdx.z - l.z) * UUU;\n\n    float j1 = l.y == U.y ? k1 : (U.y - fIdx.y) * k1 + (fIdx.y - l.y) * k2;\n    float j2 = l.y == U.y ? k3 : (U.y - fIdx.y) * k3 + (fIdx.y - l.y) * k4;\n\n    return l.x == U.x ? j1 : (U.x - fIdx.x) * j1 + (fIdx.x - l.x) * j2;\n}\n\nfloat ADIAG(ivec3 idx, ivec3 count, int texLength, sampler2D types) {\n  if (!checkIdx(idx, count - 1)) return 0.0;\n  vec2 uv = XYZtoUV(idx, texLength, count);\n\n  ivec3 mIi = idx - ivec3(1,0,0);\n  ivec3 mJi = idx - ivec3(0,1,0);\n  ivec3 mKi = idx - ivec3(0,0,1);\n  ivec3 pIi = idx + ivec3(1,0,0);\n  ivec3 pJi = idx + ivec3(0,1,0);\n  ivec3 pKi = idx + ivec3(0,0,1);\n\n  vec2 mI = XYZtoUV(mIi, texLength, count);\n  vec2 mJ = XYZtoUV(mJi, texLength, count);\n  vec2 mK = XYZtoUV(mKi, texLength, count);\n  vec2 pI = XYZtoUV(pIi, texLength, count);\n  vec2 pJ = XYZtoUV(pJi, texLength, count);\n  vec2 pK = XYZtoUV(pKi, texLength, count);\n\n\n  float diag = 6.0;\n\n  if (texture2D(types, uv)[0] != 1.0) {\n    return 0.0;\n  }\n\n  if (!checkIdx(mIi, count - 1) || texture2D(types, mI)[0] == 2.0) diag--;\n  if (!checkIdx(mJi, count - 1) || texture2D(types, mJ)[0] == 2.0) diag--;\n  if (!checkIdx(mKi, count - 1) || texture2D(types, mK)[0] == 2.0) diag--;\n  if (!checkIdx(pIi, count - 1) || texture2D(types, pI)[0] == 2.0) diag--;\n  if (!checkIdx(pJi, count - 1) || texture2D(types, pJ)[0] == 2.0) diag--;\n  if (!checkIdx(pKi, count - 1) || texture2D(types, pK)[0] == 2.0) diag--;\n\n  return diag;\n}\n\nfloat AMAT(ivec3 idx1, ivec3 idx2, ivec3 count, int texLength, sampler2D types) {\n  vec2 uv1 = XYZtoUV(idx1, texLength, count);\n  vec2 uv2 = XYZtoUV(idx2, texLength, count);\n\n  if (!checkIdx(idx1, count - 1) || texture2D(types, uv1)[0] != 1.0) return 0.0;\n  if (!checkIdx(idx2, count - 1) || texture2D(types, uv2)[0] != 1.0) return 0.0;\n\n  return -1.0;\n}\n\nvoid main() {\n  ivec3 idx = UVtoXYZ(f_uv, u_texLength, u_count);\n\n  gl_FragColor = vec4(\n    AMAT(idx, idx + ivec3(1,0,0), u_count, u_texLength, u_types),\n    AMAT(idx, idx + ivec3(0,1,0), u_count, u_texLength, u_types),\n    AMAT(idx, idx + ivec3(0,0,1), u_count, u_texLength, u_types),\n    ADIAG(idx, u_count, u_texLength, u_types)\n  );\n}\n"

/***/ }),
/* 18 */
/***/ (function(module, exports) {

	module.exports = "precision highp float;\n\nuniform ivec3 u_count;\nuniform sampler2D u_types;\nuniform sampler2D u_A;\nuniform int u_texLength;\nuniform float u_scale;\nvarying vec2 f_uv;\n\nivec3 toXYZ(int idx, ivec3 count) {\n    int z = idx / (count.x * count.y);\n    int y = (idx - z * (count.x * count.y)) / count.x;\n    int x = idx - y * count.x - z * (count.x * count.y);\n\n    return ivec3(x,y,z);\n}\n\nint toFlat(ivec3 idx, ivec3 count) {\n    return idx.x + idx.y * count.x + idx.z * count.x * count.y;\n}\n\nivec3 UVtoXYZ(vec2 uv, int texLength, ivec3 count) {\n    ivec2 pIdx = ivec2(floor(float(texLength) * uv));\n    int idx = pIdx.x + pIdx.y * texLength;\n    return toXYZ(idx, count);\n}\n\nvec2 XYZtoUV(ivec3 idx, int texLength, ivec3 count) {\n    int i = toFlat(idx, count);\n    int v = i / texLength;\n    int u = i - v * texLength;\n    return (vec2(u, v) + 0.5) / float(texLength);\n}\n\nvec4 gridAt(sampler2D grid, ivec3 idx, ivec3 count, int texLength) {\n    vec2 uv = XYZtoUV(idx, texLength, count);\n    \n    return texture2D(grid, uv);\n}\n\nfloat gridComponentAt(sampler2D grid, ivec3 idx, ivec3 count, int texLength, int c) {\n    vec2 uv = XYZtoUV(idx, texLength, count);\n    \n    if (c == 0) return texture2D(grid, uv)[0];\n    if (c == 1) return texture2D(grid, uv)[1];\n    if (c == 2) return texture2D(grid, uv)[2];\n    if (c == 3) return texture2D(grid, uv)[3];\n    return 0.0;\n}\n\nbool checkIdx(ivec3 idx, ivec3 count) {\n    return all(greaterThanEqual(idx, ivec3(0,0,0))) && all(lessThan(idx, count));\n}\n\nivec3 clampIdx(ivec3 idx, ivec3 low, ivec3 high) {\n    return ivec3(clamp(vec3(idx), vec3(low), vec3(high)));\n}\n\nvec3 fractionalIndexOf(vec3 pos, vec3 min, float cellSize) {\n    return (pos - min) / cellSize;\n}\n\nivec3 indexOf(vec3 pos, vec3 min, float cellSize) {\n    return ivec3(floor(fractionalIndexOf(pos, min, cellSize)));\n}\n\nvec3 positionOf(ivec3 idx, vec3 min, float cellSize) {\n    return vec3(idx)*cellSize + min;\n}\n\n// Scatter and gather must clamp to the same staggered face lattice.\nvec3 faceIndex(vec3 pos, vec3 min, vec3 offset, ivec3 count, float cellSize) {\n    vec3 fIdx = fractionalIndexOf(pos, min, cellSize) + offset;\n    return clamp(fIdx, vec3(0.0), vec3(count - 1) - ceil(abs(offset)));\n}\n\nvec4 gridInterpolate(sampler2D grid, vec3 pos, vec3 min, vec3 offset, ivec3 count, int texLength, float cellSize) {\n    \n    vec3 fIdx = faceIndex(pos, min, offset, count, cellSize);\n    vec3 l = floor(fIdx);\n    vec3 U = ceil(fIdx);\n\n    vec4 lll = gridAt(grid, ivec3(l.x, l.y, l.z), count, texLength);\n    vec4 llU = gridAt(grid, ivec3(l.x, l.y, U.z), count, texLength);\n    vec4 lUl = gridAt(grid, ivec3(l.x, U.y, l.z), count, texLength);\n    vec4 lUU = gridAt(grid, ivec3(l.x, U.y, U.z), count, texLength);\n    vec4 Ull = gridAt(grid, ivec3(U.x, l.y, l.z), count, texLength);\n    vec4 UlU = gridAt(grid, ivec3(U.x, l.y, U.z), count, texLength);\n    vec4 UUl = gridAt(grid, ivec3(U.x, U.y, l.z), count, texLength);\n    vec4 UUU = gridAt(grid, ivec3(U.x, U.y, U.z), count, texLength);\n\n    vec4 k1 = l.z == U.z ? lll : (U.z - fIdx.z) * lll + (fIdx.z - l.z) * llU;\n    vec4 k2 = l.z == U.z ? lUl : (U.z - fIdx.z) * lUl + (fIdx.z - l.z) * lUU;\n    vec4 k3 = l.z == U.z ? Ull : (U.z - fIdx.z) * Ull + (fIdx.z - l.z) * UlU;\n    vec4 k4 = l.z == U.z ? UUl : (U.z - fIdx.z) * UUl + (fIdx.z - l.z) * UUU;\n\n    vec4 j1 = l.y == U.y ? k1 : (U.y - fIdx.y) * k1 + (fIdx.y - l.y) * k2;\n    vec4 j2 = l.y == U.y ? k3 : (U.y - fIdx.y) * k3 + (fIdx.y - l.y) * k4;\n\n    return l.x == U.x ? j1 : (U.x - fIdx.x) * j1 + (fIdx.x - l.x) * j2;\n}\n\nfloat gridComponentInterpolate(sampler2D grid, vec3 pos, vec3 min, vec3 offset, ivec3 count, int texLength, float cellSize, int c) {\n    \n    vec3 fIdx = faceIndex(pos, min, offset, count, cellSize);\n    vec3 l = floor(fIdx);\n    vec3 U = ceil(fIdx);\n\n    float lll = gridComponentAt(grid, ivec3(l.x, l.y, l.z), count, texLength, c);\n    float llU = gridComponentAt(grid, ivec3(l.x, l.y, U.z), count, texLength, c);\n    float lUl = gridComponentAt(grid, ivec3(l.x, U.y, l.z), count, texLength, c);\n    float lUU = gridComponentAt(grid, ivec3(l.x, U.y, U.z), count, texLength, c);\n    float Ull = gridComponentAt(grid, ivec3(U.x, l.y, l.z), count, texLength, c);\n    float UlU = gridComponentAt(grid, ivec3(U.x, l.y, U.z), count, texLength, c);\n    float UUl = gridComponentAt(grid, ivec3(U.x, U.y, l.z), count, texLength, c);\n    float UUU = gridComponentAt(grid, ivec3(U.x, U.y, U.z), count, texLength, c);\n\n    float k1 = l.z == U.z ? lll : (U.z - fIdx.z) * lll + (fIdx.z - l.z) * llU;\n    float k2 = l.z == U.z ? lUl : (U.z - fIdx.z) * lUl + (fIdx.z - l.z) * lUU;\n    float k3 = l.z == U.z ? Ull : (U.z - fIdx.z) * Ull + (fIdx.z - l.z) * UlU;\n    float k4 = l.z == U.z ? UUl : (U.z - fIdx.z) * UUl + (fIdx.z - l.z) * UUU;\n\n    float j1 = l.y == U.y ? k1 : (U.y - fIdx.y) * k1 + (fIdx.y - l.y) * k2;\n    float j2 = l.y == U.y ? k3 : (U.y - fIdx.y) * k3 + (fIdx.y - l.y) * k4;\n\n    return l.x == U.x ? j1 : (U.x - fIdx.x) * j1 + (fIdx.x - l.x) * j2;\n}\n\nvoid main() {\n    ivec3 idx = UVtoXYZ(f_uv, u_texLength, u_count);\n    if (!checkIdx(idx, u_count - 1) || texture2D(u_types, f_uv).r != 1.0) {\n        gl_FragColor = vec4(0.0);\n        return;\n    }\n\n    // enforceBoundary has already substituted the stationary wall velocities.\n    vec3 lo = texture2D(u_A, f_uv).xyz;\n    vec3 hi = vec3(gridAt(u_A, idx + ivec3(1,0,0), u_count, u_texLength).x,\n                   gridAt(u_A, idx + ivec3(0,1,0), u_count, u_texLength).y,\n                   gridAt(u_A, idx + ivec3(0,0,1), u_count, u_texLength).z);\n    float b = -u_scale * dot(hi - lo, vec3(1.0));\n    // Channels are pressure, residual, temporary vector, search direction.\n    gl_FragColor = vec4(0.0, b, 0.0, b);\n}\n"

/***/ }),
/* 19 */
/***/ (function(module, exports) {

	module.exports = "precision highp float;\n\nuniform sampler2D u_A;\nuniform int u_texLength;\nuniform ivec3 u_count;\nvarying vec2 f_uv;\n\nivec3 toXYZ(int idx, ivec3 count) {\n    int z = idx / (count.x * count.y);\n    int y = (idx - z * (count.x * count.y)) / count.x;\n    int x = idx - y * count.x - z * (count.x * count.y);\n\n    return ivec3(x,y,z);\n}\n\nint toFlat(ivec3 idx, ivec3 count) {\n    return idx.x + idx.y * count.x + idx.z * count.x * count.y;\n}\n\nivec3 UVtoXYZ(vec2 uv, int texLength, ivec3 count) {\n    ivec2 pIdx = ivec2(floor(float(texLength) * uv));\n    int idx = pIdx.x + pIdx.y * texLength;\n    return toXYZ(idx, count);\n}\n\nvec2 XYZtoUV(ivec3 idx, int texLength, ivec3 count) {\n    int i = toFlat(idx, count);\n    int v = i / texLength;\n    int u = i - v * texLength;\n    return (vec2(u, v) + 0.5) / float(texLength);\n}\n\nvec4 gridAt(sampler2D grid, ivec3 idx, ivec3 count, int texLength) {\n    vec2 uv = XYZtoUV(idx, texLength, count);\n    \n    return texture2D(grid, uv);\n}\n\nfloat gridComponentAt(sampler2D grid, ivec3 idx, ivec3 count, int texLength, int c) {\n    vec2 uv = XYZtoUV(idx, texLength, count);\n    \n    if (c == 0) return texture2D(grid, uv)[0];\n    if (c == 1) return texture2D(grid, uv)[1];\n    if (c == 2) return texture2D(grid, uv)[2];\n    if (c == 3) return texture2D(grid, uv)[3];\n    return 0.0;\n}\n\nbool checkIdx(ivec3 idx, ivec3 count) {\n    return all(greaterThanEqual(idx, ivec3(0,0,0))) && all(lessThan(idx, count));\n}\n\nivec3 clampIdx(ivec3 idx, ivec3 low, ivec3 high) {\n    return ivec3(clamp(vec3(idx), vec3(low), vec3(high)));\n}\n\nvec3 fractionalIndexOf(vec3 pos, vec3 min, float cellSize) {\n    return (pos - min) / cellSize;\n}\n\nivec3 indexOf(vec3 pos, vec3 min, float cellSize) {\n    return ivec3(floor(fractionalIndexOf(pos, min, cellSize)));\n}\n\nvec3 positionOf(ivec3 idx, vec3 min, float cellSize) {\n    return vec3(idx)*cellSize + min;\n}\n\n// Scatter and gather must clamp to the same staggered face lattice.\nvec3 faceIndex(vec3 pos, vec3 min, vec3 offset, ivec3 count, float cellSize) {\n    vec3 fIdx = fractionalIndexOf(pos, min, cellSize) + offset;\n    return clamp(fIdx, vec3(0.0), vec3(count - 1) - ceil(abs(offset)));\n}\n\nvec4 gridInterpolate(sampler2D grid, vec3 pos, vec3 min, vec3 offset, ivec3 count, int texLength, float cellSize) {\n    \n    vec3 fIdx = faceIndex(pos, min, offset, count, cellSize);\n    vec3 l = floor(fIdx);\n    vec3 U = ceil(fIdx);\n\n    vec4 lll = gridAt(grid, ivec3(l.x, l.y, l.z), count, texLength);\n    vec4 llU = gridAt(grid, ivec3(l.x, l.y, U.z), count, texLength);\n    vec4 lUl = gridAt(grid, ivec3(l.x, U.y, l.z), count, texLength);\n    vec4 lUU = gridAt(grid, ivec3(l.x, U.y, U.z), count, texLength);\n    vec4 Ull = gridAt(grid, ivec3(U.x, l.y, l.z), count, texLength);\n    vec4 UlU = gridAt(grid, ivec3(U.x, l.y, U.z), count, texLength);\n    vec4 UUl = gridAt(grid, ivec3(U.x, U.y, l.z), count, texLength);\n    vec4 UUU = gridAt(grid, ivec3(U.x, U.y, U.z), count, texLength);\n\n    vec4 k1 = l.z == U.z ? lll : (U.z - fIdx.z) * lll + (fIdx.z - l.z) * llU;\n    vec4 k2 = l.z == U.z ? lUl : (U.z - fIdx.z) * lUl + (fIdx.z - l.z) * lUU;\n    vec4 k3 = l.z == U.z ? Ull : (U.z - fIdx.z) * Ull + (fIdx.z - l.z) * UlU;\n    vec4 k4 = l.z == U.z ? UUl : (U.z - fIdx.z) * UUl + (fIdx.z - l.z) * UUU;\n\n    vec4 j1 = l.y == U.y ? k1 : (U.y - fIdx.y) * k1 + (fIdx.y - l.y) * k2;\n    vec4 j2 = l.y == U.y ? k3 : (U.y - fIdx.y) * k3 + (fIdx.y - l.y) * k4;\n\n    return l.x == U.x ? j1 : (U.x - fIdx.x) * j1 + (fIdx.x - l.x) * j2;\n}\n\nfloat gridComponentInterpolate(sampler2D grid, vec3 pos, vec3 min, vec3 offset, ivec3 count, int texLength, float cellSize, int c) {\n    \n    vec3 fIdx = faceIndex(pos, min, offset, count, cellSize);\n    vec3 l = floor(fIdx);\n    vec3 U = ceil(fIdx);\n\n    float lll = gridComponentAt(grid, ivec3(l.x, l.y, l.z), count, texLength, c);\n    float llU = gridComponentAt(grid, ivec3(l.x, l.y, U.z), count, texLength, c);\n    float lUl = gridComponentAt(grid, ivec3(l.x, U.y, l.z), count, texLength, c);\n    float lUU = gridComponentAt(grid, ivec3(l.x, U.y, U.z), count, texLength, c);\n    float Ull = gridComponentAt(grid, ivec3(U.x, l.y, l.z), count, texLength, c);\n    float UlU = gridComponentAt(grid, ivec3(U.x, l.y, U.z), count, texLength, c);\n    float UUl = gridComponentAt(grid, ivec3(U.x, U.y, l.z), count, texLength, c);\n    float UUU = gridComponentAt(grid, ivec3(U.x, U.y, U.z), count, texLength, c);\n\n    float k1 = l.z == U.z ? lll : (U.z - fIdx.z) * lll + (fIdx.z - l.z) * llU;\n    float k2 = l.z == U.z ? lUl : (U.z - fIdx.z) * lUl + (fIdx.z - l.z) * lUU;\n    float k3 = l.z == U.z ? Ull : (U.z - fIdx.z) * Ull + (fIdx.z - l.z) * UlU;\n    float k4 = l.z == U.z ? UUl : (U.z - fIdx.z) * UUl + (fIdx.z - l.z) * UUU;\n\n    float j1 = l.y == U.y ? k1 : (U.y - fIdx.y) * k1 + (fIdx.y - l.y) * k2;\n    float j2 = l.y == U.y ? k3 : (U.y - fIdx.y) * k3 + (fIdx.y - l.y) * k4;\n\n    return l.x == U.x ? j1 : (U.x - fIdx.x) * j1 + (fIdx.x - l.x) * j2;\n}\n\nfloat inverseDiagonal(ivec3 cell) {\n    if (!checkIdx(cell, u_count - 1)) return 0.0;\n    float d = gridAt(u_A, cell, u_count, u_texLength).w;\n    return d > 0.0 ? 1.0 / d : 0.0;\n}\n\nvoid main() {\n    ivec3 idx = UVtoXYZ(f_uv, u_texLength, u_count);\n    float d = texture2D(u_A, f_uv).w;\n    if (d == 0.0) {\n        gl_FragColor = vec4(0.0);\n        return;\n    }\n\n    // Red-black IC(0), stored in LDL^T form. Every edge joins opposite\n    // colors, so only black pivots depend on previously eliminated cells.\n    bool black = mod(float(idx.x + idx.y + idx.z), 2.0) == 1.0;\n    float pivot = d;\n    if (black) {\n        pivot -= inverseDiagonal(idx - ivec3(1,0,0)) + inverseDiagonal(idx + ivec3(1,0,0))\n               + inverseDiagonal(idx - ivec3(0,1,0)) + inverseDiagonal(idx + ivec3(0,1,0))\n               + inverseDiagonal(idx - ivec3(0,0,1)) + inverseDiagonal(idx + ivec3(0,0,1));\n        if (pivot < 0.25 * d) pivot = d;\n    }\n    gl_FragColor = vec4(1.0 / pivot, float(black), 0.0, 0.0);\n}\n"

/***/ }),
/* 20 */
/***/ (function(module, exports) {

	module.exports = "precision highp float;\n\nuniform sampler2D u_pcg;\nuniform sampler2D u_A;\nuniform int u_step;\nuniform int u_texLength;\nuniform ivec3 u_count;\nuniform bool u_setS;\nvarying vec2 f_uv;\n\nivec3 toXYZ(int idx, ivec3 count) {\n    int z = idx / (count.x * count.y);\n    int y = (idx - z * (count.x * count.y)) / count.x;\n    int x = idx - y * count.x - z * (count.x * count.y);\n\n    return ivec3(x,y,z);\n}\n\nint toFlat(ivec3 idx, ivec3 count) {\n    return idx.x + idx.y * count.x + idx.z * count.x * count.y;\n}\n\nivec3 UVtoXYZ(vec2 uv, int texLength, ivec3 count) {\n    ivec2 pIdx = ivec2(floor(float(texLength) * uv));\n    int idx = pIdx.x + pIdx.y * texLength;\n    return toXYZ(idx, count);\n}\n\nvec2 XYZtoUV(ivec3 idx, int texLength, ivec3 count) {\n    int i = toFlat(idx, count);\n    int v = i / texLength;\n    int u = i - v * texLength;\n    return (vec2(u, v) + 0.5) / float(texLength);\n}\n\nvec4 gridAt(sampler2D grid, ivec3 idx, ivec3 count, int texLength) {\n    vec2 uv = XYZtoUV(idx, texLength, count);\n    \n    return texture2D(grid, uv);\n}\n\nfloat gridComponentAt(sampler2D grid, ivec3 idx, ivec3 count, int texLength, int c) {\n    vec2 uv = XYZtoUV(idx, texLength, count);\n    \n    if (c == 0) return texture2D(grid, uv)[0];\n    if (c == 1) return texture2D(grid, uv)[1];\n    if (c == 2) return texture2D(grid, uv)[2];\n    if (c == 3) return texture2D(grid, uv)[3];\n    return 0.0;\n}\n\nbool checkIdx(ivec3 idx, ivec3 count) {\n    return all(greaterThanEqual(idx, ivec3(0,0,0))) && all(lessThan(idx, count));\n}\n\nivec3 clampIdx(ivec3 idx, ivec3 low, ivec3 high) {\n    return ivec3(clamp(vec3(idx), vec3(low), vec3(high)));\n}\n\nvec3 fractionalIndexOf(vec3 pos, vec3 min, float cellSize) {\n    return (pos - min) / cellSize;\n}\n\nivec3 indexOf(vec3 pos, vec3 min, float cellSize) {\n    return ivec3(floor(fractionalIndexOf(pos, min, cellSize)));\n}\n\nvec3 positionOf(ivec3 idx, vec3 min, float cellSize) {\n    return vec3(idx)*cellSize + min;\n}\n\n// Scatter and gather must clamp to the same staggered face lattice.\nvec3 faceIndex(vec3 pos, vec3 min, vec3 offset, ivec3 count, float cellSize) {\n    vec3 fIdx = fractionalIndexOf(pos, min, cellSize) + offset;\n    return clamp(fIdx, vec3(0.0), vec3(count - 1) - ceil(abs(offset)));\n}\n\nvec4 gridInterpolate(sampler2D grid, vec3 pos, vec3 min, vec3 offset, ivec3 count, int texLength, float cellSize) {\n    \n    vec3 fIdx = faceIndex(pos, min, offset, count, cellSize);\n    vec3 l = floor(fIdx);\n    vec3 U = ceil(fIdx);\n\n    vec4 lll = gridAt(grid, ivec3(l.x, l.y, l.z), count, texLength);\n    vec4 llU = gridAt(grid, ivec3(l.x, l.y, U.z), count, texLength);\n    vec4 lUl = gridAt(grid, ivec3(l.x, U.y, l.z), count, texLength);\n    vec4 lUU = gridAt(grid, ivec3(l.x, U.y, U.z), count, texLength);\n    vec4 Ull = gridAt(grid, ivec3(U.x, l.y, l.z), count, texLength);\n    vec4 UlU = gridAt(grid, ivec3(U.x, l.y, U.z), count, texLength);\n    vec4 UUl = gridAt(grid, ivec3(U.x, U.y, l.z), count, texLength);\n    vec4 UUU = gridAt(grid, ivec3(U.x, U.y, U.z), count, texLength);\n\n    vec4 k1 = l.z == U.z ? lll : (U.z - fIdx.z) * lll + (fIdx.z - l.z) * llU;\n    vec4 k2 = l.z == U.z ? lUl : (U.z - fIdx.z) * lUl + (fIdx.z - l.z) * lUU;\n    vec4 k3 = l.z == U.z ? Ull : (U.z - fIdx.z) * Ull + (fIdx.z - l.z) * UlU;\n    vec4 k4 = l.z == U.z ? UUl : (U.z - fIdx.z) * UUl + (fIdx.z - l.z) * UUU;\n\n    vec4 j1 = l.y == U.y ? k1 : (U.y - fIdx.y) * k1 + (fIdx.y - l.y) * k2;\n    vec4 j2 = l.y == U.y ? k3 : (U.y - fIdx.y) * k3 + (fIdx.y - l.y) * k4;\n\n    return l.x == U.x ? j1 : (U.x - fIdx.x) * j1 + (fIdx.x - l.x) * j2;\n}\n\nfloat gridComponentInterpolate(sampler2D grid, vec3 pos, vec3 min, vec3 offset, ivec3 count, int texLength, float cellSize, int c) {\n    \n    vec3 fIdx = faceIndex(pos, min, offset, count, cellSize);\n    vec3 l = floor(fIdx);\n    vec3 U = ceil(fIdx);\n\n    float lll = gridComponentAt(grid, ivec3(l.x, l.y, l.z), count, texLength, c);\n    float llU = gridComponentAt(grid, ivec3(l.x, l.y, U.z), count, texLength, c);\n    float lUl = gridComponentAt(grid, ivec3(l.x, U.y, l.z), count, texLength, c);\n    float lUU = gridComponentAt(grid, ivec3(l.x, U.y, U.z), count, texLength, c);\n    float Ull = gridComponentAt(grid, ivec3(U.x, l.y, l.z), count, texLength, c);\n    float UlU = gridComponentAt(grid, ivec3(U.x, l.y, U.z), count, texLength, c);\n    float UUl = gridComponentAt(grid, ivec3(U.x, U.y, l.z), count, texLength, c);\n    float UUU = gridComponentAt(grid, ivec3(U.x, U.y, U.z), count, texLength, c);\n\n    float k1 = l.z == U.z ? lll : (U.z - fIdx.z) * lll + (fIdx.z - l.z) * llU;\n    float k2 = l.z == U.z ? lUl : (U.z - fIdx.z) * lUl + (fIdx.z - l.z) * lUU;\n    float k3 = l.z == U.z ? Ull : (U.z - fIdx.z) * Ull + (fIdx.z - l.z) * UlU;\n    float k4 = l.z == U.z ? UUl : (U.z - fIdx.z) * UUl + (fIdx.z - l.z) * UUU;\n\n    float j1 = l.y == U.y ? k1 : (U.y - fIdx.y) * k1 + (fIdx.y - l.y) * k2;\n    float j2 = l.y == U.y ? k3 : (U.y - fIdx.y) * k3 + (fIdx.y - l.y) * k4;\n\n    return l.x == U.x ? j1 : (U.x - fIdx.x) * j1 + (fIdx.x - l.x) * j2;\n}\n\n// H = I - L D^-1. The stored off-diagonals point in the positive directions.\n// For H, read the entry and the diagonal from the preceding row.\nfloat lowerTerm(ivec3 neighbor, int axis) {\n    if (!checkIdx(neighbor, u_count - 1)) return 0.0;\n    vec2 uv = XYZtoUV(neighbor, u_texLength, u_count);\n    vec4 row = texture2D(u_A, uv);\n    float a = axis == 0 ? row.x : (axis == 1 ? row.y : row.z);\n    return a * texture2D(u_pcg, uv).z / max(row.w, 1.0);\n}\n\nvoid main() {\n    ivec3 idx = UVtoXYZ(f_uv, u_texLength, u_count);\n    vec4 curr = texture2D(u_pcg, f_uv);\n    vec4 row = texture2D(u_A, f_uv);\n    if (row.w == 0.0) {\n        gl_FragColor = vec4(0.0);\n        return;\n    }\n\n    if (u_step == 0) {\n        // H^T r uses the current row's diagonal. The positive boundary\n        // faces occupy allocated padding, and their coefficients are zero.\n        vec3 r = vec3(gridAt(u_pcg, idx + ivec3(1,0,0), u_count, u_texLength).y,\n                      gridAt(u_pcg, idx + ivec3(0,1,0), u_count, u_texLength).y,\n                      gridAt(u_pcg, idx + ivec3(0,0,1), u_count, u_texLength).y);\n        curr.z = curr.y - dot(row.xyz, r) / row.w;\n    } else {\n        // H (H^T r). Only the initial application initializes s.\n        curr.z -= lowerTerm(idx - ivec3(1,0,0), 0)\n                + lowerTerm(idx - ivec3(0,1,0), 1)\n                + lowerTerm(idx - ivec3(0,0,1), 2);\n        if (u_setS) curr.w = curr.z;\n    }\n    gl_FragColor = curr;\n}\n"

/***/ }),
/* 21 */
/***/ (function(module, exports) {

	module.exports = "precision highp float;\n\nuniform sampler2D u_pcg;\nuniform sampler2D u_pre;\nuniform ivec3 u_count;\nuniform int u_texLength;\nuniform int u_step;\nuniform bool u_setS;\nvarying vec2 f_uv;\n\nivec3 toXYZ(int idx, ivec3 count) {\n    int z = idx / (count.x * count.y);\n    int y = (idx - z * (count.x * count.y)) / count.x;\n    int x = idx - y * count.x - z * (count.x * count.y);\n\n    return ivec3(x,y,z);\n}\n\nint toFlat(ivec3 idx, ivec3 count) {\n    return idx.x + idx.y * count.x + idx.z * count.x * count.y;\n}\n\nivec3 UVtoXYZ(vec2 uv, int texLength, ivec3 count) {\n    ivec2 pIdx = ivec2(floor(float(texLength) * uv));\n    int idx = pIdx.x + pIdx.y * texLength;\n    return toXYZ(idx, count);\n}\n\nvec2 XYZtoUV(ivec3 idx, int texLength, ivec3 count) {\n    int i = toFlat(idx, count);\n    int v = i / texLength;\n    int u = i - v * texLength;\n    return (vec2(u, v) + 0.5) / float(texLength);\n}\n\nvec4 gridAt(sampler2D grid, ivec3 idx, ivec3 count, int texLength) {\n    vec2 uv = XYZtoUV(idx, texLength, count);\n    \n    return texture2D(grid, uv);\n}\n\nfloat gridComponentAt(sampler2D grid, ivec3 idx, ivec3 count, int texLength, int c) {\n    vec2 uv = XYZtoUV(idx, texLength, count);\n    \n    if (c == 0) return texture2D(grid, uv)[0];\n    if (c == 1) return texture2D(grid, uv)[1];\n    if (c == 2) return texture2D(grid, uv)[2];\n    if (c == 3) return texture2D(grid, uv)[3];\n    return 0.0;\n}\n\nbool checkIdx(ivec3 idx, ivec3 count) {\n    return all(greaterThanEqual(idx, ivec3(0,0,0))) && all(lessThan(idx, count));\n}\n\nivec3 clampIdx(ivec3 idx, ivec3 low, ivec3 high) {\n    return ivec3(clamp(vec3(idx), vec3(low), vec3(high)));\n}\n\nvec3 fractionalIndexOf(vec3 pos, vec3 min, float cellSize) {\n    return (pos - min) / cellSize;\n}\n\nivec3 indexOf(vec3 pos, vec3 min, float cellSize) {\n    return ivec3(floor(fractionalIndexOf(pos, min, cellSize)));\n}\n\nvec3 positionOf(ivec3 idx, vec3 min, float cellSize) {\n    return vec3(idx)*cellSize + min;\n}\n\n// Scatter and gather must clamp to the same staggered face lattice.\nvec3 faceIndex(vec3 pos, vec3 min, vec3 offset, ivec3 count, float cellSize) {\n    vec3 fIdx = fractionalIndexOf(pos, min, cellSize) + offset;\n    return clamp(fIdx, vec3(0.0), vec3(count - 1) - ceil(abs(offset)));\n}\n\nvec4 gridInterpolate(sampler2D grid, vec3 pos, vec3 min, vec3 offset, ivec3 count, int texLength, float cellSize) {\n    \n    vec3 fIdx = faceIndex(pos, min, offset, count, cellSize);\n    vec3 l = floor(fIdx);\n    vec3 U = ceil(fIdx);\n\n    vec4 lll = gridAt(grid, ivec3(l.x, l.y, l.z), count, texLength);\n    vec4 llU = gridAt(grid, ivec3(l.x, l.y, U.z), count, texLength);\n    vec4 lUl = gridAt(grid, ivec3(l.x, U.y, l.z), count, texLength);\n    vec4 lUU = gridAt(grid, ivec3(l.x, U.y, U.z), count, texLength);\n    vec4 Ull = gridAt(grid, ivec3(U.x, l.y, l.z), count, texLength);\n    vec4 UlU = gridAt(grid, ivec3(U.x, l.y, U.z), count, texLength);\n    vec4 UUl = gridAt(grid, ivec3(U.x, U.y, l.z), count, texLength);\n    vec4 UUU = gridAt(grid, ivec3(U.x, U.y, U.z), count, texLength);\n\n    vec4 k1 = l.z == U.z ? lll : (U.z - fIdx.z) * lll + (fIdx.z - l.z) * llU;\n    vec4 k2 = l.z == U.z ? lUl : (U.z - fIdx.z) * lUl + (fIdx.z - l.z) * lUU;\n    vec4 k3 = l.z == U.z ? Ull : (U.z - fIdx.z) * Ull + (fIdx.z - l.z) * UlU;\n    vec4 k4 = l.z == U.z ? UUl : (U.z - fIdx.z) * UUl + (fIdx.z - l.z) * UUU;\n\n    vec4 j1 = l.y == U.y ? k1 : (U.y - fIdx.y) * k1 + (fIdx.y - l.y) * k2;\n    vec4 j2 = l.y == U.y ? k3 : (U.y - fIdx.y) * k3 + (fIdx.y - l.y) * k4;\n\n    return l.x == U.x ? j1 : (U.x - fIdx.x) * j1 + (fIdx.x - l.x) * j2;\n}\n\nfloat gridComponentInterpolate(sampler2D grid, vec3 pos, vec3 min, vec3 offset, ivec3 count, int texLength, float cellSize, int c) {\n    \n    vec3 fIdx = faceIndex(pos, min, offset, count, cellSize);\n    vec3 l = floor(fIdx);\n    vec3 U = ceil(fIdx);\n\n    float lll = gridComponentAt(grid, ivec3(l.x, l.y, l.z), count, texLength, c);\n    float llU = gridComponentAt(grid, ivec3(l.x, l.y, U.z), count, texLength, c);\n    float lUl = gridComponentAt(grid, ivec3(l.x, U.y, l.z), count, texLength, c);\n    float lUU = gridComponentAt(grid, ivec3(l.x, U.y, U.z), count, texLength, c);\n    float Ull = gridComponentAt(grid, ivec3(U.x, l.y, l.z), count, texLength, c);\n    float UlU = gridComponentAt(grid, ivec3(U.x, l.y, U.z), count, texLength, c);\n    float UUl = gridComponentAt(grid, ivec3(U.x, U.y, l.z), count, texLength, c);\n    float UUU = gridComponentAt(grid, ivec3(U.x, U.y, U.z), count, texLength, c);\n\n    float k1 = l.z == U.z ? lll : (U.z - fIdx.z) * lll + (fIdx.z - l.z) * llU;\n    float k2 = l.z == U.z ? lUl : (U.z - fIdx.z) * lUl + (fIdx.z - l.z) * lUU;\n    float k3 = l.z == U.z ? Ull : (U.z - fIdx.z) * Ull + (fIdx.z - l.z) * UlU;\n    float k4 = l.z == U.z ? UUl : (U.z - fIdx.z) * UUl + (fIdx.z - l.z) * UUU;\n\n    float j1 = l.y == U.y ? k1 : (U.y - fIdx.y) * k1 + (fIdx.y - l.y) * k2;\n    float j2 = l.y == U.y ? k3 : (U.y - fIdx.y) * k3 + (fIdx.y - l.y) * k4;\n\n    return l.x == U.x ? j1 : (U.x - fIdx.x) * j1 + (fIdx.x - l.x) * j2;\n}\n\nfloat neighborValue(ivec3 cell) {\n    if (!checkIdx(cell, u_count - 1)) return 0.0;\n    vec2 uv = XYZtoUV(cell, u_texLength, u_count);\n    vec4 neighbor = texture2D(u_pcg, uv);\n    // Nonfluid cells have zero inverse pivot and zero intermediate value.\n    return u_step == 0 ? neighbor.y * texture2D(u_pre, uv).x : neighbor.z;\n}\n\nvoid main() {\n    vec4 curr = texture2D(u_pcg, f_uv);\n    vec2 factor = texture2D(u_pre, f_uv).xy;\n    if (factor.x == 0.0) {\n        gl_FragColor = vec4(0.0);\n        return;\n    }\n\n    // Forward solve and diagonal scaling, then backward substitution.\n    // Red values in the first pass depend only on their own residual.\n    bool black = factor.y == 1.0;\n    if (u_step == 0) curr.z = curr.y * factor.x;\n    if (black == (u_step == 0)) {\n        ivec3 idx = UVtoXYZ(f_uv, u_texLength, u_count);\n        float sum = neighborValue(idx - ivec3(1,0,0)) + neighborValue(idx + ivec3(1,0,0))\n                  + neighborValue(idx - ivec3(0,1,0)) + neighborValue(idx + ivec3(0,1,0))\n                  + neighborValue(idx - ivec3(0,0,1)) + neighborValue(idx + ivec3(0,0,1));\n        curr.z += factor.x * sum;\n    }\n    if (u_step == 1 && u_setS) curr.w = curr.z;\n    gl_FragColor = curr;\n}\n"

/***/ }),
/* 22 */
/***/ (function(module, exports) {

	module.exports = "\nattribute float v_id;\nuniform ivec3 u_count;\nuniform int u_texLength;\nuniform sampler2D u_pcg;\nvarying vec4 val;\nvarying float keep;\nuniform bool u_preconditioned;\n\nivec3 toXYZ(int idx, ivec3 count) {\n    int z = idx / (count.x * count.y);\n    int y = (idx - z * (count.x * count.y)) / count.x;\n    int x = idx - y * count.x - z * (count.x * count.y);\n\n    return ivec3(x,y,z);\n}\n\nint toFlat(ivec3 idx, ivec3 count) {\n    return idx.x + idx.y * count.x + idx.z * count.x * count.y;\n}\n\nivec3 UVtoXYZ(vec2 uv, int texLength, ivec3 count) {\n    ivec2 pIdx = ivec2(floor(float(texLength) * uv));\n    int idx = pIdx.x + pIdx.y * texLength;\n    return toXYZ(idx, count);\n}\n\nvec2 XYZtoUV(ivec3 idx, int texLength, ivec3 count) {\n    int i = toFlat(idx, count);\n    int v = i / texLength;\n    int u = i - v * texLength;\n    return (vec2(u, v) + 0.5) / float(texLength);\n}\n\nvec4 gridAt(sampler2D grid, ivec3 idx, ivec3 count, int texLength) {\n    vec2 uv = XYZtoUV(idx, texLength, count);\n    \n    return texture2D(grid, uv);\n}\n\nfloat gridComponentAt(sampler2D grid, ivec3 idx, ivec3 count, int texLength, int c) {\n    vec2 uv = XYZtoUV(idx, texLength, count);\n    \n    if (c == 0) return texture2D(grid, uv)[0];\n    if (c == 1) return texture2D(grid, uv)[1];\n    if (c == 2) return texture2D(grid, uv)[2];\n    if (c == 3) return texture2D(grid, uv)[3];\n    return 0.0;\n}\n\nbool checkIdx(ivec3 idx, ivec3 count) {\n    return all(greaterThanEqual(idx, ivec3(0,0,0))) && all(lessThan(idx, count));\n}\n\nivec3 clampIdx(ivec3 idx, ivec3 low, ivec3 high) {\n    return ivec3(clamp(vec3(idx), vec3(low), vec3(high)));\n}\n\nvec3 fractionalIndexOf(vec3 pos, vec3 min, float cellSize) {\n    return (pos - min) / cellSize;\n}\n\nivec3 indexOf(vec3 pos, vec3 min, float cellSize) {\n    return ivec3(floor(fractionalIndexOf(pos, min, cellSize)));\n}\n\nvec3 positionOf(ivec3 idx, vec3 min, float cellSize) {\n    return vec3(idx)*cellSize + min;\n}\n\n// Scatter and gather must clamp to the same staggered face lattice.\nvec3 faceIndex(vec3 pos, vec3 min, vec3 offset, ivec3 count, float cellSize) {\n    vec3 fIdx = fractionalIndexOf(pos, min, cellSize) + offset;\n    return clamp(fIdx, vec3(0.0), vec3(count - 1) - ceil(abs(offset)));\n}\n\nvec4 gridInterpolate(sampler2D grid, vec3 pos, vec3 min, vec3 offset, ivec3 count, int texLength, float cellSize) {\n    \n    vec3 fIdx = faceIndex(pos, min, offset, count, cellSize);\n    vec3 l = floor(fIdx);\n    vec3 U = ceil(fIdx);\n\n    vec4 lll = gridAt(grid, ivec3(l.x, l.y, l.z), count, texLength);\n    vec4 llU = gridAt(grid, ivec3(l.x, l.y, U.z), count, texLength);\n    vec4 lUl = gridAt(grid, ivec3(l.x, U.y, l.z), count, texLength);\n    vec4 lUU = gridAt(grid, ivec3(l.x, U.y, U.z), count, texLength);\n    vec4 Ull = gridAt(grid, ivec3(U.x, l.y, l.z), count, texLength);\n    vec4 UlU = gridAt(grid, ivec3(U.x, l.y, U.z), count, texLength);\n    vec4 UUl = gridAt(grid, ivec3(U.x, U.y, l.z), count, texLength);\n    vec4 UUU = gridAt(grid, ivec3(U.x, U.y, U.z), count, texLength);\n\n    vec4 k1 = l.z == U.z ? lll : (U.z - fIdx.z) * lll + (fIdx.z - l.z) * llU;\n    vec4 k2 = l.z == U.z ? lUl : (U.z - fIdx.z) * lUl + (fIdx.z - l.z) * lUU;\n    vec4 k3 = l.z == U.z ? Ull : (U.z - fIdx.z) * Ull + (fIdx.z - l.z) * UlU;\n    vec4 k4 = l.z == U.z ? UUl : (U.z - fIdx.z) * UUl + (fIdx.z - l.z) * UUU;\n\n    vec4 j1 = l.y == U.y ? k1 : (U.y - fIdx.y) * k1 + (fIdx.y - l.y) * k2;\n    vec4 j2 = l.y == U.y ? k3 : (U.y - fIdx.y) * k3 + (fIdx.y - l.y) * k4;\n\n    return l.x == U.x ? j1 : (U.x - fIdx.x) * j1 + (fIdx.x - l.x) * j2;\n}\n\nfloat gridComponentInterpolate(sampler2D grid, vec3 pos, vec3 min, vec3 offset, ivec3 count, int texLength, float cellSize, int c) {\n    \n    vec3 fIdx = faceIndex(pos, min, offset, count, cellSize);\n    vec3 l = floor(fIdx);\n    vec3 U = ceil(fIdx);\n\n    float lll = gridComponentAt(grid, ivec3(l.x, l.y, l.z), count, texLength, c);\n    float llU = gridComponentAt(grid, ivec3(l.x, l.y, U.z), count, texLength, c);\n    float lUl = gridComponentAt(grid, ivec3(l.x, U.y, l.z), count, texLength, c);\n    float lUU = gridComponentAt(grid, ivec3(l.x, U.y, U.z), count, texLength, c);\n    float Ull = gridComponentAt(grid, ivec3(U.x, l.y, l.z), count, texLength, c);\n    float UlU = gridComponentAt(grid, ivec3(U.x, l.y, U.z), count, texLength, c);\n    float UUl = gridComponentAt(grid, ivec3(U.x, U.y, l.z), count, texLength, c);\n    float UUU = gridComponentAt(grid, ivec3(U.x, U.y, U.z), count, texLength, c);\n\n    float k1 = l.z == U.z ? lll : (U.z - fIdx.z) * lll + (fIdx.z - l.z) * llU;\n    float k2 = l.z == U.z ? lUl : (U.z - fIdx.z) * lUl + (fIdx.z - l.z) * lUU;\n    float k3 = l.z == U.z ? Ull : (U.z - fIdx.z) * Ull + (fIdx.z - l.z) * UlU;\n    float k4 = l.z == U.z ? UUl : (U.z - fIdx.z) * UUl + (fIdx.z - l.z) * UUU;\n\n    float j1 = l.y == U.y ? k1 : (U.y - fIdx.y) * k1 + (fIdx.y - l.y) * k2;\n    float j2 = l.y == U.y ? k3 : (U.y - fIdx.y) * k3 + (fIdx.y - l.y) * k4;\n\n    return l.x == U.x ? j1 : (U.x - fIdx.x) * j1 + (fIdx.x - l.x) * j2;\n}\n\nvoid main() {\n  gl_PointSize = 1.0;\n\n  int id = int(v_id);\n\n  ivec3 idx = toXYZ(id, u_count);\n\n  vec4 texVal = texture2D(u_pcg, XYZtoUV(idx, u_texLength, u_count));\n\n  keep = 1.0;\n\n  if (u_preconditioned) {\n    texVal[0] = texVal[1] * texVal[2];\n  } else {\n    texVal[0] = texVal[1] * texVal[1];\n  }\n  \n  val = texVal;\n\n  if (!checkIdx(idx, u_count-1)) val = vec4(0);\n\n  gl_Position = vec4(0,0,0,1);\n}"

/***/ }),
/* 23 */
/***/ (function(module, exports) {

	module.exports = "\nprecision highp float;\n\nvarying vec4 val;\nvarying float keep;\n\nvoid main() {\n  if (keep != 1.0) discard;\n  gl_FragColor = val;\n}"

/***/ }),
/* 24 */
/***/ (function(module, exports) {

	module.exports = "\nprecision highp float;\n\nuniform sampler2D u_A;\nuniform sampler2D u_pcg;\nuniform ivec3 u_count;\nuniform int u_texLength;\nuniform float u_scale;\n\nvarying vec2 f_uv;\n\nivec3 toXYZ(int idx, ivec3 count) {\n    int z = idx / (count.x * count.y);\n    int y = (idx - z * (count.x * count.y)) / count.x;\n    int x = idx - y * count.x - z * (count.x * count.y);\n\n    return ivec3(x,y,z);\n}\n\nint toFlat(ivec3 idx, ivec3 count) {\n    return idx.x + idx.y * count.x + idx.z * count.x * count.y;\n}\n\nivec3 UVtoXYZ(vec2 uv, int texLength, ivec3 count) {\n    ivec2 pIdx = ivec2(floor(float(texLength) * uv));\n    int idx = pIdx.x + pIdx.y * texLength;\n    return toXYZ(idx, count);\n}\n\nvec2 XYZtoUV(ivec3 idx, int texLength, ivec3 count) {\n    int i = toFlat(idx, count);\n    int v = i / texLength;\n    int u = i - v * texLength;\n    return (vec2(u, v) + 0.5) / float(texLength);\n}\n\nvec4 gridAt(sampler2D grid, ivec3 idx, ivec3 count, int texLength) {\n    vec2 uv = XYZtoUV(idx, texLength, count);\n    \n    return texture2D(grid, uv);\n}\n\nfloat gridComponentAt(sampler2D grid, ivec3 idx, ivec3 count, int texLength, int c) {\n    vec2 uv = XYZtoUV(idx, texLength, count);\n    \n    if (c == 0) return texture2D(grid, uv)[0];\n    if (c == 1) return texture2D(grid, uv)[1];\n    if (c == 2) return texture2D(grid, uv)[2];\n    if (c == 3) return texture2D(grid, uv)[3];\n    return 0.0;\n}\n\nbool checkIdx(ivec3 idx, ivec3 count) {\n    return all(greaterThanEqual(idx, ivec3(0,0,0))) && all(lessThan(idx, count));\n}\n\nivec3 clampIdx(ivec3 idx, ivec3 low, ivec3 high) {\n    return ivec3(clamp(vec3(idx), vec3(low), vec3(high)));\n}\n\nvec3 fractionalIndexOf(vec3 pos, vec3 min, float cellSize) {\n    return (pos - min) / cellSize;\n}\n\nivec3 indexOf(vec3 pos, vec3 min, float cellSize) {\n    return ivec3(floor(fractionalIndexOf(pos, min, cellSize)));\n}\n\nvec3 positionOf(ivec3 idx, vec3 min, float cellSize) {\n    return vec3(idx)*cellSize + min;\n}\n\n// Scatter and gather must clamp to the same staggered face lattice.\nvec3 faceIndex(vec3 pos, vec3 min, vec3 offset, ivec3 count, float cellSize) {\n    vec3 fIdx = fractionalIndexOf(pos, min, cellSize) + offset;\n    return clamp(fIdx, vec3(0.0), vec3(count - 1) - ceil(abs(offset)));\n}\n\nvec4 gridInterpolate(sampler2D grid, vec3 pos, vec3 min, vec3 offset, ivec3 count, int texLength, float cellSize) {\n    \n    vec3 fIdx = faceIndex(pos, min, offset, count, cellSize);\n    vec3 l = floor(fIdx);\n    vec3 U = ceil(fIdx);\n\n    vec4 lll = gridAt(grid, ivec3(l.x, l.y, l.z), count, texLength);\n    vec4 llU = gridAt(grid, ivec3(l.x, l.y, U.z), count, texLength);\n    vec4 lUl = gridAt(grid, ivec3(l.x, U.y, l.z), count, texLength);\n    vec4 lUU = gridAt(grid, ivec3(l.x, U.y, U.z), count, texLength);\n    vec4 Ull = gridAt(grid, ivec3(U.x, l.y, l.z), count, texLength);\n    vec4 UlU = gridAt(grid, ivec3(U.x, l.y, U.z), count, texLength);\n    vec4 UUl = gridAt(grid, ivec3(U.x, U.y, l.z), count, texLength);\n    vec4 UUU = gridAt(grid, ivec3(U.x, U.y, U.z), count, texLength);\n\n    vec4 k1 = l.z == U.z ? lll : (U.z - fIdx.z) * lll + (fIdx.z - l.z) * llU;\n    vec4 k2 = l.z == U.z ? lUl : (U.z - fIdx.z) * lUl + (fIdx.z - l.z) * lUU;\n    vec4 k3 = l.z == U.z ? Ull : (U.z - fIdx.z) * Ull + (fIdx.z - l.z) * UlU;\n    vec4 k4 = l.z == U.z ? UUl : (U.z - fIdx.z) * UUl + (fIdx.z - l.z) * UUU;\n\n    vec4 j1 = l.y == U.y ? k1 : (U.y - fIdx.y) * k1 + (fIdx.y - l.y) * k2;\n    vec4 j2 = l.y == U.y ? k3 : (U.y - fIdx.y) * k3 + (fIdx.y - l.y) * k4;\n\n    return l.x == U.x ? j1 : (U.x - fIdx.x) * j1 + (fIdx.x - l.x) * j2;\n}\n\nfloat gridComponentInterpolate(sampler2D grid, vec3 pos, vec3 min, vec3 offset, ivec3 count, int texLength, float cellSize, int c) {\n    \n    vec3 fIdx = faceIndex(pos, min, offset, count, cellSize);\n    vec3 l = floor(fIdx);\n    vec3 U = ceil(fIdx);\n\n    float lll = gridComponentAt(grid, ivec3(l.x, l.y, l.z), count, texLength, c);\n    float llU = gridComponentAt(grid, ivec3(l.x, l.y, U.z), count, texLength, c);\n    float lUl = gridComponentAt(grid, ivec3(l.x, U.y, l.z), count, texLength, c);\n    float lUU = gridComponentAt(grid, ivec3(l.x, U.y, U.z), count, texLength, c);\n    float Ull = gridComponentAt(grid, ivec3(U.x, l.y, l.z), count, texLength, c);\n    float UlU = gridComponentAt(grid, ivec3(U.x, l.y, U.z), count, texLength, c);\n    float UUl = gridComponentAt(grid, ivec3(U.x, U.y, l.z), count, texLength, c);\n    float UUU = gridComponentAt(grid, ivec3(U.x, U.y, U.z), count, texLength, c);\n\n    float k1 = l.z == U.z ? lll : (U.z - fIdx.z) * lll + (fIdx.z - l.z) * llU;\n    float k2 = l.z == U.z ? lUl : (U.z - fIdx.z) * lUl + (fIdx.z - l.z) * lUU;\n    float k3 = l.z == U.z ? Ull : (U.z - fIdx.z) * Ull + (fIdx.z - l.z) * UlU;\n    float k4 = l.z == U.z ? UUl : (U.z - fIdx.z) * UUl + (fIdx.z - l.z) * UUU;\n\n    float j1 = l.y == U.y ? k1 : (U.y - fIdx.y) * k1 + (fIdx.y - l.y) * k2;\n    float j2 = l.y == U.y ? k3 : (U.y - fIdx.y) * k3 + (fIdx.y - l.y) * k4;\n\n    return l.x == U.x ? j1 : (U.x - fIdx.x) * j1 + (fIdx.x - l.x) * j2;\n}\n\n#define GET(grid, uv, c) (texture2D(grid, uv)[c])\n#define Aplusi(uv) GET(u_A, uv, 0)\n#define Aplusj(uv) GET(u_A, uv, 1)\n#define Aplusk(uv) GET(u_A, uv, 2)\n#define Adiag(uv) GET(u_A, uv, 3)\n\nvoid main() {\n  ivec3 idx = UVtoXYZ(f_uv, u_texLength, u_count);\n  vec4 curr = texture2D(u_pcg, f_uv);\n  if (Adiag(f_uv) == 0.0) {\n    gl_FragColor = vec4(0.0);\n    return;\n  }\n\n  ivec3 mIi = idx - ivec3(1,0,0);\n  ivec3 mJi = idx - ivec3(0,1,0);\n  ivec3 mKi = idx - ivec3(0,0,1);\n  ivec3 pIi = idx + ivec3(1,0,0);\n  ivec3 pJi = idx + ivec3(0,1,0);\n  ivec3 pKi = idx + ivec3(0,0,1);\n\n  vec2 mI = XYZtoUV(mIi, u_texLength, u_count);\n  vec2 mJ = XYZtoUV(mJi, u_texLength, u_count);\n  vec2 mK = XYZtoUV(mKi, u_texLength, u_count);\n  vec2 pI = XYZtoUV(pIi, u_texLength, u_count);\n  vec2 pJ = XYZtoUV(pJi, u_texLength, u_count);\n  vec2 pK = XYZtoUV(pKi, u_texLength, u_count);\n\n  float val = 0.0;\n  if (checkIdx(mIi, u_count - 1)) {\n    val += Aplusi(mI) * GET(u_pcg, mI, 3);\n  }\n  if (checkIdx(mJi, u_count - 1)) {\n    val += Aplusj(mJ) * GET(u_pcg, mJ, 3);\n  }\n  if (checkIdx(mKi, u_count - 1)) {\n    val += Aplusk(mK) * GET(u_pcg, mK, 3);\n  }\n\n  val += Adiag(f_uv) * GET(u_pcg, f_uv, 3);\n\n  if (checkIdx(pIi, u_count - 1)) {\n    val += Aplusi(f_uv) * GET(u_pcg, pI, 3);\n  }\n  if (checkIdx(pJi, u_count - 1)) {\n    val += Aplusj(f_uv) * GET(u_pcg, pJ, 3);\n  }\n  if (checkIdx(pKi, u_count - 1)) {\n    val += Aplusk(f_uv) * GET(u_pcg, pK, 3);\n  }\n\n  curr[2] = u_scale * val;\n  gl_FragColor = curr;\n}\n"

/***/ }),
/* 25 */
/***/ (function(module, exports) {

	module.exports = "\nattribute float v_id;\nuniform ivec3 u_count;\nuniform int u_texLength;\nuniform sampler2D u_pcg;\nvarying vec4 val;\nvarying float keep;\n\nivec3 toXYZ(int idx, ivec3 count) {\n    int z = idx / (count.x * count.y);\n    int y = (idx - z * (count.x * count.y)) / count.x;\n    int x = idx - y * count.x - z * (count.x * count.y);\n\n    return ivec3(x,y,z);\n}\n\nint toFlat(ivec3 idx, ivec3 count) {\n    return idx.x + idx.y * count.x + idx.z * count.x * count.y;\n}\n\nivec3 UVtoXYZ(vec2 uv, int texLength, ivec3 count) {\n    ivec2 pIdx = ivec2(floor(float(texLength) * uv));\n    int idx = pIdx.x + pIdx.y * texLength;\n    return toXYZ(idx, count);\n}\n\nvec2 XYZtoUV(ivec3 idx, int texLength, ivec3 count) {\n    int i = toFlat(idx, count);\n    int v = i / texLength;\n    int u = i - v * texLength;\n    return (vec2(u, v) + 0.5) / float(texLength);\n}\n\nvec4 gridAt(sampler2D grid, ivec3 idx, ivec3 count, int texLength) {\n    vec2 uv = XYZtoUV(idx, texLength, count);\n    \n    return texture2D(grid, uv);\n}\n\nfloat gridComponentAt(sampler2D grid, ivec3 idx, ivec3 count, int texLength, int c) {\n    vec2 uv = XYZtoUV(idx, texLength, count);\n    \n    if (c == 0) return texture2D(grid, uv)[0];\n    if (c == 1) return texture2D(grid, uv)[1];\n    if (c == 2) return texture2D(grid, uv)[2];\n    if (c == 3) return texture2D(grid, uv)[3];\n    return 0.0;\n}\n\nbool checkIdx(ivec3 idx, ivec3 count) {\n    return all(greaterThanEqual(idx, ivec3(0,0,0))) && all(lessThan(idx, count));\n}\n\nivec3 clampIdx(ivec3 idx, ivec3 low, ivec3 high) {\n    return ivec3(clamp(vec3(idx), vec3(low), vec3(high)));\n}\n\nvec3 fractionalIndexOf(vec3 pos, vec3 min, float cellSize) {\n    return (pos - min) / cellSize;\n}\n\nivec3 indexOf(vec3 pos, vec3 min, float cellSize) {\n    return ivec3(floor(fractionalIndexOf(pos, min, cellSize)));\n}\n\nvec3 positionOf(ivec3 idx, vec3 min, float cellSize) {\n    return vec3(idx)*cellSize + min;\n}\n\n// Scatter and gather must clamp to the same staggered face lattice.\nvec3 faceIndex(vec3 pos, vec3 min, vec3 offset, ivec3 count, float cellSize) {\n    vec3 fIdx = fractionalIndexOf(pos, min, cellSize) + offset;\n    return clamp(fIdx, vec3(0.0), vec3(count - 1) - ceil(abs(offset)));\n}\n\nvec4 gridInterpolate(sampler2D grid, vec3 pos, vec3 min, vec3 offset, ivec3 count, int texLength, float cellSize) {\n    \n    vec3 fIdx = faceIndex(pos, min, offset, count, cellSize);\n    vec3 l = floor(fIdx);\n    vec3 U = ceil(fIdx);\n\n    vec4 lll = gridAt(grid, ivec3(l.x, l.y, l.z), count, texLength);\n    vec4 llU = gridAt(grid, ivec3(l.x, l.y, U.z), count, texLength);\n    vec4 lUl = gridAt(grid, ivec3(l.x, U.y, l.z), count, texLength);\n    vec4 lUU = gridAt(grid, ivec3(l.x, U.y, U.z), count, texLength);\n    vec4 Ull = gridAt(grid, ivec3(U.x, l.y, l.z), count, texLength);\n    vec4 UlU = gridAt(grid, ivec3(U.x, l.y, U.z), count, texLength);\n    vec4 UUl = gridAt(grid, ivec3(U.x, U.y, l.z), count, texLength);\n    vec4 UUU = gridAt(grid, ivec3(U.x, U.y, U.z), count, texLength);\n\n    vec4 k1 = l.z == U.z ? lll : (U.z - fIdx.z) * lll + (fIdx.z - l.z) * llU;\n    vec4 k2 = l.z == U.z ? lUl : (U.z - fIdx.z) * lUl + (fIdx.z - l.z) * lUU;\n    vec4 k3 = l.z == U.z ? Ull : (U.z - fIdx.z) * Ull + (fIdx.z - l.z) * UlU;\n    vec4 k4 = l.z == U.z ? UUl : (U.z - fIdx.z) * UUl + (fIdx.z - l.z) * UUU;\n\n    vec4 j1 = l.y == U.y ? k1 : (U.y - fIdx.y) * k1 + (fIdx.y - l.y) * k2;\n    vec4 j2 = l.y == U.y ? k3 : (U.y - fIdx.y) * k3 + (fIdx.y - l.y) * k4;\n\n    return l.x == U.x ? j1 : (U.x - fIdx.x) * j1 + (fIdx.x - l.x) * j2;\n}\n\nfloat gridComponentInterpolate(sampler2D grid, vec3 pos, vec3 min, vec3 offset, ivec3 count, int texLength, float cellSize, int c) {\n    \n    vec3 fIdx = faceIndex(pos, min, offset, count, cellSize);\n    vec3 l = floor(fIdx);\n    vec3 U = ceil(fIdx);\n\n    float lll = gridComponentAt(grid, ivec3(l.x, l.y, l.z), count, texLength, c);\n    float llU = gridComponentAt(grid, ivec3(l.x, l.y, U.z), count, texLength, c);\n    float lUl = gridComponentAt(grid, ivec3(l.x, U.y, l.z), count, texLength, c);\n    float lUU = gridComponentAt(grid, ivec3(l.x, U.y, U.z), count, texLength, c);\n    float Ull = gridComponentAt(grid, ivec3(U.x, l.y, l.z), count, texLength, c);\n    float UlU = gridComponentAt(grid, ivec3(U.x, l.y, U.z), count, texLength, c);\n    float UUl = gridComponentAt(grid, ivec3(U.x, U.y, l.z), count, texLength, c);\n    float UUU = gridComponentAt(grid, ivec3(U.x, U.y, U.z), count, texLength, c);\n\n    float k1 = l.z == U.z ? lll : (U.z - fIdx.z) * lll + (fIdx.z - l.z) * llU;\n    float k2 = l.z == U.z ? lUl : (U.z - fIdx.z) * lUl + (fIdx.z - l.z) * lUU;\n    float k3 = l.z == U.z ? Ull : (U.z - fIdx.z) * Ull + (fIdx.z - l.z) * UlU;\n    float k4 = l.z == U.z ? UUl : (U.z - fIdx.z) * UUl + (fIdx.z - l.z) * UUU;\n\n    float j1 = l.y == U.y ? k1 : (U.y - fIdx.y) * k1 + (fIdx.y - l.y) * k2;\n    float j2 = l.y == U.y ? k3 : (U.y - fIdx.y) * k3 + (fIdx.y - l.y) * k4;\n\n    return l.x == U.x ? j1 : (U.x - fIdx.x) * j1 + (fIdx.x - l.x) * j2;\n}\n\nvoid main() {\n  gl_PointSize = 1.0;\n\n  int id = int(v_id);\n\n  ivec3 idx = toXYZ(id, u_count);\n\n  vec4 texVal = texture2D(u_pcg, XYZtoUV(idx, u_texLength, u_count));\n\n  keep = 1.0;\n  // val = vec4(vec3(texVal[1]), 1);\n  // val = vec4(2);\n  texVal[0] = texVal[2] * texVal[3];\n  val = texVal;\n\n  if (!checkIdx(idx, u_count-1)) val = vec4(0);\n\n  gl_Position = vec4(0,0,0,1);\n}"

/***/ }),
/* 26 */
/***/ (function(module, exports) {

	module.exports = "precision highp float;\n\nuniform sampler2D u_pcg;\nuniform sampler2D u_const;\nuniform float u_sigmaRow;\nvarying vec2 f_uv;\n\nvoid main() {\n    vec4 curr = texture2D(u_pcg, f_uv);\n    float sigma = texture2D(u_const, vec2(0.0, u_sigmaRow)).x;\n    float sAs = texture2D(u_const, vec2(1.0, 0.0)).x;\n    float alpha = sigma > 0.0 && sAs > 0.0 ? sigma / sAs : 0.0;\n    curr.x += alpha * curr.w;\n    curr.y -= alpha * curr.z;\n    gl_FragColor = curr;\n}\n"

/***/ }),
/* 27 */
/***/ (function(module, exports) {

	module.exports = "precision highp float;\n\nuniform sampler2D u_pcg;\nuniform sampler2D u_const;\nuniform float u_sigmaRow;\nuniform bool u_preconditioned;\nvarying vec2 f_uv;\n\nvoid main() {\n    vec4 curr = texture2D(u_pcg, f_uv);\n    float sigma = texture2D(u_const, vec2(0.0, u_sigmaRow)).x;\n    float sigmaNew = texture2D(u_const, vec2(0.0, 1.0 - u_sigmaRow)).x;\n    float beta = sigma > 0.0 ? sigmaNew / sigma : 0.0;\n    // Without preconditioning, z still holds A*s. CG needs the new residual.\n    curr.w = (u_preconditioned ? curr.z : curr.y) + beta * curr.w;\n    gl_FragColor = curr;\n}\n"

/***/ }),
/* 28 */
/***/ (function(module, exports) {

	module.exports = "precision highp float;\n\nuniform sampler2D u_grid;\nuniform sampler2D u_types;\nuniform sampler2D u_pcg;\nuniform float u_scale;\nuniform int u_texLength;\nuniform ivec3 u_count;\nvarying vec2 f_uv;\n\nivec3 toXYZ(int idx, ivec3 count) {\n    int z = idx / (count.x * count.y);\n    int y = (idx - z * (count.x * count.y)) / count.x;\n    int x = idx - y * count.x - z * (count.x * count.y);\n\n    return ivec3(x,y,z);\n}\n\nint toFlat(ivec3 idx, ivec3 count) {\n    return idx.x + idx.y * count.x + idx.z * count.x * count.y;\n}\n\nivec3 UVtoXYZ(vec2 uv, int texLength, ivec3 count) {\n    ivec2 pIdx = ivec2(floor(float(texLength) * uv));\n    int idx = pIdx.x + pIdx.y * texLength;\n    return toXYZ(idx, count);\n}\n\nvec2 XYZtoUV(ivec3 idx, int texLength, ivec3 count) {\n    int i = toFlat(idx, count);\n    int v = i / texLength;\n    int u = i - v * texLength;\n    return (vec2(u, v) + 0.5) / float(texLength);\n}\n\nvec4 gridAt(sampler2D grid, ivec3 idx, ivec3 count, int texLength) {\n    vec2 uv = XYZtoUV(idx, texLength, count);\n    \n    return texture2D(grid, uv);\n}\n\nfloat gridComponentAt(sampler2D grid, ivec3 idx, ivec3 count, int texLength, int c) {\n    vec2 uv = XYZtoUV(idx, texLength, count);\n    \n    if (c == 0) return texture2D(grid, uv)[0];\n    if (c == 1) return texture2D(grid, uv)[1];\n    if (c == 2) return texture2D(grid, uv)[2];\n    if (c == 3) return texture2D(grid, uv)[3];\n    return 0.0;\n}\n\nbool checkIdx(ivec3 idx, ivec3 count) {\n    return all(greaterThanEqual(idx, ivec3(0,0,0))) && all(lessThan(idx, count));\n}\n\nivec3 clampIdx(ivec3 idx, ivec3 low, ivec3 high) {\n    return ivec3(clamp(vec3(idx), vec3(low), vec3(high)));\n}\n\nvec3 fractionalIndexOf(vec3 pos, vec3 min, float cellSize) {\n    return (pos - min) / cellSize;\n}\n\nivec3 indexOf(vec3 pos, vec3 min, float cellSize) {\n    return ivec3(floor(fractionalIndexOf(pos, min, cellSize)));\n}\n\nvec3 positionOf(ivec3 idx, vec3 min, float cellSize) {\n    return vec3(idx)*cellSize + min;\n}\n\n// Scatter and gather must clamp to the same staggered face lattice.\nvec3 faceIndex(vec3 pos, vec3 min, vec3 offset, ivec3 count, float cellSize) {\n    vec3 fIdx = fractionalIndexOf(pos, min, cellSize) + offset;\n    return clamp(fIdx, vec3(0.0), vec3(count - 1) - ceil(abs(offset)));\n}\n\nvec4 gridInterpolate(sampler2D grid, vec3 pos, vec3 min, vec3 offset, ivec3 count, int texLength, float cellSize) {\n    \n    vec3 fIdx = faceIndex(pos, min, offset, count, cellSize);\n    vec3 l = floor(fIdx);\n    vec3 U = ceil(fIdx);\n\n    vec4 lll = gridAt(grid, ivec3(l.x, l.y, l.z), count, texLength);\n    vec4 llU = gridAt(grid, ivec3(l.x, l.y, U.z), count, texLength);\n    vec4 lUl = gridAt(grid, ivec3(l.x, U.y, l.z), count, texLength);\n    vec4 lUU = gridAt(grid, ivec3(l.x, U.y, U.z), count, texLength);\n    vec4 Ull = gridAt(grid, ivec3(U.x, l.y, l.z), count, texLength);\n    vec4 UlU = gridAt(grid, ivec3(U.x, l.y, U.z), count, texLength);\n    vec4 UUl = gridAt(grid, ivec3(U.x, U.y, l.z), count, texLength);\n    vec4 UUU = gridAt(grid, ivec3(U.x, U.y, U.z), count, texLength);\n\n    vec4 k1 = l.z == U.z ? lll : (U.z - fIdx.z) * lll + (fIdx.z - l.z) * llU;\n    vec4 k2 = l.z == U.z ? lUl : (U.z - fIdx.z) * lUl + (fIdx.z - l.z) * lUU;\n    vec4 k3 = l.z == U.z ? Ull : (U.z - fIdx.z) * Ull + (fIdx.z - l.z) * UlU;\n    vec4 k4 = l.z == U.z ? UUl : (U.z - fIdx.z) * UUl + (fIdx.z - l.z) * UUU;\n\n    vec4 j1 = l.y == U.y ? k1 : (U.y - fIdx.y) * k1 + (fIdx.y - l.y) * k2;\n    vec4 j2 = l.y == U.y ? k3 : (U.y - fIdx.y) * k3 + (fIdx.y - l.y) * k4;\n\n    return l.x == U.x ? j1 : (U.x - fIdx.x) * j1 + (fIdx.x - l.x) * j2;\n}\n\nfloat gridComponentInterpolate(sampler2D grid, vec3 pos, vec3 min, vec3 offset, ivec3 count, int texLength, float cellSize, int c) {\n    \n    vec3 fIdx = faceIndex(pos, min, offset, count, cellSize);\n    vec3 l = floor(fIdx);\n    vec3 U = ceil(fIdx);\n\n    float lll = gridComponentAt(grid, ivec3(l.x, l.y, l.z), count, texLength, c);\n    float llU = gridComponentAt(grid, ivec3(l.x, l.y, U.z), count, texLength, c);\n    float lUl = gridComponentAt(grid, ivec3(l.x, U.y, l.z), count, texLength, c);\n    float lUU = gridComponentAt(grid, ivec3(l.x, U.y, U.z), count, texLength, c);\n    float Ull = gridComponentAt(grid, ivec3(U.x, l.y, l.z), count, texLength, c);\n    float UlU = gridComponentAt(grid, ivec3(U.x, l.y, U.z), count, texLength, c);\n    float UUl = gridComponentAt(grid, ivec3(U.x, U.y, l.z), count, texLength, c);\n    float UUU = gridComponentAt(grid, ivec3(U.x, U.y, U.z), count, texLength, c);\n\n    float k1 = l.z == U.z ? lll : (U.z - fIdx.z) * lll + (fIdx.z - l.z) * llU;\n    float k2 = l.z == U.z ? lUl : (U.z - fIdx.z) * lUl + (fIdx.z - l.z) * lUU;\n    float k3 = l.z == U.z ? Ull : (U.z - fIdx.z) * Ull + (fIdx.z - l.z) * UlU;\n    float k4 = l.z == U.z ? UUl : (U.z - fIdx.z) * UUl + (fIdx.z - l.z) * UUU;\n\n    float j1 = l.y == U.y ? k1 : (U.y - fIdx.y) * k1 + (fIdx.y - l.y) * k2;\n    float j2 = l.y == U.y ? k3 : (U.y - fIdx.y) * k3 + (fIdx.y - l.y) * k4;\n\n    return l.x == U.x ? j1 : (U.x - fIdx.x) * j1 + (fIdx.x - l.x) * j2;\n}\n\nfloat projectFace(float velocity, ivec3 lo, float pressure) {\n    if (!checkIdx(lo, u_count - 1)) return 0.0;\n    vec2 uv = XYZtoUV(lo, u_texLength, u_count);\n    if (texture2D(u_types, uv).r == 2.0) return 0.0;\n    // Air has zero pressure, so an air-air face is unchanged.\n    return velocity - u_scale * (pressure - texture2D(u_pcg, uv).r);\n}\n\nvoid main() {\n    ivec3 idx = UVtoXYZ(f_uv, u_texLength, u_count);\n    vec4 velocity = texture2D(u_grid, f_uv);\n    if (!checkIdx(idx, u_count - 1) || texture2D(u_types, f_uv).r == 2.0) {\n        velocity.xyz = vec3(0.0);\n    } else {\n        float pressure = texture2D(u_pcg, f_uv).r;\n        velocity.x = projectFace(velocity.x, idx - ivec3(1,0,0), pressure);\n        velocity.y = projectFace(velocity.y, idx - ivec3(0,1,0), pressure);\n        velocity.z = projectFace(velocity.z, idx - ivec3(0,0,1), pressure);\n    }\n    gl_FragColor = velocity;\n}\n"

/***/ }),
/* 29 */
/***/ (function(module, exports) {

	module.exports = "precision highp float;\n\nuniform sampler2D u_grid;\nuniform sampler2D u_types;\nuniform int u_texLength;\nuniform ivec3 u_count;\nuniform bool u_first;\nuniform bool u_extend;\nvarying vec2 f_uv;\n\nivec3 toXYZ(int idx, ivec3 count) {\n    int z = idx / (count.x * count.y);\n    int y = (idx - z * (count.x * count.y)) / count.x;\n    int x = idx - y * count.x - z * (count.x * count.y);\n\n    return ivec3(x,y,z);\n}\n\nint toFlat(ivec3 idx, ivec3 count) {\n    return idx.x + idx.y * count.x + idx.z * count.x * count.y;\n}\n\nivec3 UVtoXYZ(vec2 uv, int texLength, ivec3 count) {\n    ivec2 pIdx = ivec2(floor(float(texLength) * uv));\n    int idx = pIdx.x + pIdx.y * texLength;\n    return toXYZ(idx, count);\n}\n\nvec2 XYZtoUV(ivec3 idx, int texLength, ivec3 count) {\n    int i = toFlat(idx, count);\n    int v = i / texLength;\n    int u = i - v * texLength;\n    return (vec2(u, v) + 0.5) / float(texLength);\n}\n\nvec4 gridAt(sampler2D grid, ivec3 idx, ivec3 count, int texLength) {\n    vec2 uv = XYZtoUV(idx, texLength, count);\n    \n    return texture2D(grid, uv);\n}\n\nfloat gridComponentAt(sampler2D grid, ivec3 idx, ivec3 count, int texLength, int c) {\n    vec2 uv = XYZtoUV(idx, texLength, count);\n    \n    if (c == 0) return texture2D(grid, uv)[0];\n    if (c == 1) return texture2D(grid, uv)[1];\n    if (c == 2) return texture2D(grid, uv)[2];\n    if (c == 3) return texture2D(grid, uv)[3];\n    return 0.0;\n}\n\nbool checkIdx(ivec3 idx, ivec3 count) {\n    return all(greaterThanEqual(idx, ivec3(0,0,0))) && all(lessThan(idx, count));\n}\n\nivec3 clampIdx(ivec3 idx, ivec3 low, ivec3 high) {\n    return ivec3(clamp(vec3(idx), vec3(low), vec3(high)));\n}\n\nvec3 fractionalIndexOf(vec3 pos, vec3 min, float cellSize) {\n    return (pos - min) / cellSize;\n}\n\nivec3 indexOf(vec3 pos, vec3 min, float cellSize) {\n    return ivec3(floor(fractionalIndexOf(pos, min, cellSize)));\n}\n\nvec3 positionOf(ivec3 idx, vec3 min, float cellSize) {\n    return vec3(idx)*cellSize + min;\n}\n\n// Scatter and gather must clamp to the same staggered face lattice.\nvec3 faceIndex(vec3 pos, vec3 min, vec3 offset, ivec3 count, float cellSize) {\n    vec3 fIdx = fractionalIndexOf(pos, min, cellSize) + offset;\n    return clamp(fIdx, vec3(0.0), vec3(count - 1) - ceil(abs(offset)));\n}\n\nvec4 gridInterpolate(sampler2D grid, vec3 pos, vec3 min, vec3 offset, ivec3 count, int texLength, float cellSize) {\n    \n    vec3 fIdx = faceIndex(pos, min, offset, count, cellSize);\n    vec3 l = floor(fIdx);\n    vec3 U = ceil(fIdx);\n\n    vec4 lll = gridAt(grid, ivec3(l.x, l.y, l.z), count, texLength);\n    vec4 llU = gridAt(grid, ivec3(l.x, l.y, U.z), count, texLength);\n    vec4 lUl = gridAt(grid, ivec3(l.x, U.y, l.z), count, texLength);\n    vec4 lUU = gridAt(grid, ivec3(l.x, U.y, U.z), count, texLength);\n    vec4 Ull = gridAt(grid, ivec3(U.x, l.y, l.z), count, texLength);\n    vec4 UlU = gridAt(grid, ivec3(U.x, l.y, U.z), count, texLength);\n    vec4 UUl = gridAt(grid, ivec3(U.x, U.y, l.z), count, texLength);\n    vec4 UUU = gridAt(grid, ivec3(U.x, U.y, U.z), count, texLength);\n\n    vec4 k1 = l.z == U.z ? lll : (U.z - fIdx.z) * lll + (fIdx.z - l.z) * llU;\n    vec4 k2 = l.z == U.z ? lUl : (U.z - fIdx.z) * lUl + (fIdx.z - l.z) * lUU;\n    vec4 k3 = l.z == U.z ? Ull : (U.z - fIdx.z) * Ull + (fIdx.z - l.z) * UlU;\n    vec4 k4 = l.z == U.z ? UUl : (U.z - fIdx.z) * UUl + (fIdx.z - l.z) * UUU;\n\n    vec4 j1 = l.y == U.y ? k1 : (U.y - fIdx.y) * k1 + (fIdx.y - l.y) * k2;\n    vec4 j2 = l.y == U.y ? k3 : (U.y - fIdx.y) * k3 + (fIdx.y - l.y) * k4;\n\n    return l.x == U.x ? j1 : (U.x - fIdx.x) * j1 + (fIdx.x - l.x) * j2;\n}\n\nfloat gridComponentInterpolate(sampler2D grid, vec3 pos, vec3 min, vec3 offset, ivec3 count, int texLength, float cellSize, int c) {\n    \n    vec3 fIdx = faceIndex(pos, min, offset, count, cellSize);\n    vec3 l = floor(fIdx);\n    vec3 U = ceil(fIdx);\n\n    float lll = gridComponentAt(grid, ivec3(l.x, l.y, l.z), count, texLength, c);\n    float llU = gridComponentAt(grid, ivec3(l.x, l.y, U.z), count, texLength, c);\n    float lUl = gridComponentAt(grid, ivec3(l.x, U.y, l.z), count, texLength, c);\n    float lUU = gridComponentAt(grid, ivec3(l.x, U.y, U.z), count, texLength, c);\n    float Ull = gridComponentAt(grid, ivec3(U.x, l.y, l.z), count, texLength, c);\n    float UlU = gridComponentAt(grid, ivec3(U.x, l.y, U.z), count, texLength, c);\n    float UUl = gridComponentAt(grid, ivec3(U.x, U.y, l.z), count, texLength, c);\n    float UUU = gridComponentAt(grid, ivec3(U.x, U.y, U.z), count, texLength, c);\n\n    float k1 = l.z == U.z ? lll : (U.z - fIdx.z) * lll + (fIdx.z - l.z) * llU;\n    float k2 = l.z == U.z ? lUl : (U.z - fIdx.z) * lUl + (fIdx.z - l.z) * lUU;\n    float k3 = l.z == U.z ? Ull : (U.z - fIdx.z) * Ull + (fIdx.z - l.z) * UlU;\n    float k4 = l.z == U.z ? UUl : (U.z - fIdx.z) * UUl + (fIdx.z - l.z) * UUU;\n\n    float j1 = l.y == U.y ? k1 : (U.y - fIdx.y) * k1 + (fIdx.y - l.y) * k2;\n    float j2 = l.y == U.y ? k3 : (U.y - fIdx.y) * k3 + (fIdx.y - l.y) * k4;\n\n    return l.x == U.x ? j1 : (U.x - fIdx.x) * j1 + (fIdx.x - l.x) * j2;\n}\n\nbool fluid(ivec3 cell) {\n    return gridAt(u_types, cell, u_count, u_texLength).r == 1.0;\n}\n\n// At each texel the three lower faces can belong to different layers.\n// Pack their validity flags in the unused alpha channel between passes.\nvec3 knownFaces(ivec3 cell, float flags) {\n    if (!u_first) return mod(floor(flags / vec3(1.0, 2.0, 4.0)), 2.0);\n    if (fluid(cell)) return vec3(1.0);\n    return vec3(cell.x > 0 && fluid(cell - ivec3(1,0,0)),\n                cell.y > 0 && fluid(cell - ivec3(0,1,0)),\n                cell.z > 0 && fluid(cell - ivec3(0,0,1)));\n}\n\nvoid accumulate(ivec3 center, ivec3 offset, inout vec3 sum, inout vec3 weights) {\n    ivec3 cell = center + offset;\n    if (!checkIdx(cell, u_count - 1)) return;\n    vec4 v = gridAt(u_grid, cell, u_count, u_texLength);\n    vec3 known = knownFaces(cell, v.w);\n    // The single-layer transfer uses only neighbors transverse to each face.\n    if (!u_extend) known *= 1.0 - abs(vec3(offset));\n    sum += v.xyz * known;\n    weights += known;\n}\n\nvoid main() {\n    ivec3 cell = UVtoXYZ(f_uv, u_texLength, u_count);\n    vec4 v = texture2D(u_grid, f_uv);\n    if (!checkIdx(cell, u_count - 1)) {\n        gl_FragColor = v;\n        return;\n    }\n\n    vec3 known = knownFaces(cell, v.w);\n    // Preserve the normal component on a wall, including the original\n    // pre-projection velocity needed to compute the FLIP increment.\n    vec3 writable = (1.0 - known) * sign(vec3(cell));\n    if (any(greaterThan(writable, vec3(0.0)))) {\n        vec3 sum = vec3(0.0), weights = vec3(0.0);\n        accumulate(cell,  ivec3(1,0,0), sum, weights);\n        accumulate(cell, -ivec3(1,0,0), sum, weights);\n        accumulate(cell,  ivec3(0,1,0), sum, weights);\n        accumulate(cell, -ivec3(0,1,0), sum, weights);\n        accumulate(cell,  ivec3(0,0,1), sum, weights);\n        accumulate(cell, -ivec3(0,0,1), sum, weights);\n        vec3 fill = writable * sign(weights);\n        v.xyz = mix(v.xyz, sum / max(weights, vec3(1.0)), fill);\n        known += fill;\n    }\n    gl_FragColor = vec4(v.xyz, dot(known, vec3(1.0, 2.0, 4.0)));\n}\n"

/***/ }),
/* 30 */
/***/ (function(module, exports) {

	module.exports = "attribute float v_id;\nuniform sampler2D u_particles;\nuniform sampler2D u_gA;\nuniform sampler2D u_gOld;\nuniform float u_cellSize;\nuniform vec3 u_min;\nuniform vec3 u_max;\nuniform ivec3 u_count;\nuniform int u_particleTexLength;\nuniform int u_gridTexLength;\nuniform float u_t;\nuniform float u_smooth;\nuniform bool u_midpoint;\nvarying vec4 val;\n\nivec3 toXYZ(int idx, ivec3 count) {\n    int z = idx / (count.x * count.y);\n    int y = (idx - z * (count.x * count.y)) / count.x;\n    int x = idx - y * count.x - z * (count.x * count.y);\n\n    return ivec3(x,y,z);\n}\n\nint toFlat(ivec3 idx, ivec3 count) {\n    return idx.x + idx.y * count.x + idx.z * count.x * count.y;\n}\n\nivec3 UVtoXYZ(vec2 uv, int texLength, ivec3 count) {\n    ivec2 pIdx = ivec2(floor(float(texLength) * uv));\n    int idx = pIdx.x + pIdx.y * texLength;\n    return toXYZ(idx, count);\n}\n\nvec2 XYZtoUV(ivec3 idx, int texLength, ivec3 count) {\n    int i = toFlat(idx, count);\n    int v = i / texLength;\n    int u = i - v * texLength;\n    return (vec2(u, v) + 0.5) / float(texLength);\n}\n\nvec4 gridAt(sampler2D grid, ivec3 idx, ivec3 count, int texLength) {\n    vec2 uv = XYZtoUV(idx, texLength, count);\n    \n    return texture2D(grid, uv);\n}\n\nfloat gridComponentAt(sampler2D grid, ivec3 idx, ivec3 count, int texLength, int c) {\n    vec2 uv = XYZtoUV(idx, texLength, count);\n    \n    if (c == 0) return texture2D(grid, uv)[0];\n    if (c == 1) return texture2D(grid, uv)[1];\n    if (c == 2) return texture2D(grid, uv)[2];\n    if (c == 3) return texture2D(grid, uv)[3];\n    return 0.0;\n}\n\nbool checkIdx(ivec3 idx, ivec3 count) {\n    return all(greaterThanEqual(idx, ivec3(0,0,0))) && all(lessThan(idx, count));\n}\n\nivec3 clampIdx(ivec3 idx, ivec3 low, ivec3 high) {\n    return ivec3(clamp(vec3(idx), vec3(low), vec3(high)));\n}\n\nvec3 fractionalIndexOf(vec3 pos, vec3 min, float cellSize) {\n    return (pos - min) / cellSize;\n}\n\nivec3 indexOf(vec3 pos, vec3 min, float cellSize) {\n    return ivec3(floor(fractionalIndexOf(pos, min, cellSize)));\n}\n\nvec3 positionOf(ivec3 idx, vec3 min, float cellSize) {\n    return vec3(idx)*cellSize + min;\n}\n\n// Scatter and gather must clamp to the same staggered face lattice.\nvec3 faceIndex(vec3 pos, vec3 min, vec3 offset, ivec3 count, float cellSize) {\n    vec3 fIdx = fractionalIndexOf(pos, min, cellSize) + offset;\n    return clamp(fIdx, vec3(0.0), vec3(count - 1) - ceil(abs(offset)));\n}\n\nvec4 gridInterpolate(sampler2D grid, vec3 pos, vec3 min, vec3 offset, ivec3 count, int texLength, float cellSize) {\n    \n    vec3 fIdx = faceIndex(pos, min, offset, count, cellSize);\n    vec3 l = floor(fIdx);\n    vec3 U = ceil(fIdx);\n\n    vec4 lll = gridAt(grid, ivec3(l.x, l.y, l.z), count, texLength);\n    vec4 llU = gridAt(grid, ivec3(l.x, l.y, U.z), count, texLength);\n    vec4 lUl = gridAt(grid, ivec3(l.x, U.y, l.z), count, texLength);\n    vec4 lUU = gridAt(grid, ivec3(l.x, U.y, U.z), count, texLength);\n    vec4 Ull = gridAt(grid, ivec3(U.x, l.y, l.z), count, texLength);\n    vec4 UlU = gridAt(grid, ivec3(U.x, l.y, U.z), count, texLength);\n    vec4 UUl = gridAt(grid, ivec3(U.x, U.y, l.z), count, texLength);\n    vec4 UUU = gridAt(grid, ivec3(U.x, U.y, U.z), count, texLength);\n\n    vec4 k1 = l.z == U.z ? lll : (U.z - fIdx.z) * lll + (fIdx.z - l.z) * llU;\n    vec4 k2 = l.z == U.z ? lUl : (U.z - fIdx.z) * lUl + (fIdx.z - l.z) * lUU;\n    vec4 k3 = l.z == U.z ? Ull : (U.z - fIdx.z) * Ull + (fIdx.z - l.z) * UlU;\n    vec4 k4 = l.z == U.z ? UUl : (U.z - fIdx.z) * UUl + (fIdx.z - l.z) * UUU;\n\n    vec4 j1 = l.y == U.y ? k1 : (U.y - fIdx.y) * k1 + (fIdx.y - l.y) * k2;\n    vec4 j2 = l.y == U.y ? k3 : (U.y - fIdx.y) * k3 + (fIdx.y - l.y) * k4;\n\n    return l.x == U.x ? j1 : (U.x - fIdx.x) * j1 + (fIdx.x - l.x) * j2;\n}\n\nfloat gridComponentInterpolate(sampler2D grid, vec3 pos, vec3 min, vec3 offset, ivec3 count, int texLength, float cellSize, int c) {\n    \n    vec3 fIdx = faceIndex(pos, min, offset, count, cellSize);\n    vec3 l = floor(fIdx);\n    vec3 U = ceil(fIdx);\n\n    float lll = gridComponentAt(grid, ivec3(l.x, l.y, l.z), count, texLength, c);\n    float llU = gridComponentAt(grid, ivec3(l.x, l.y, U.z), count, texLength, c);\n    float lUl = gridComponentAt(grid, ivec3(l.x, U.y, l.z), count, texLength, c);\n    float lUU = gridComponentAt(grid, ivec3(l.x, U.y, U.z), count, texLength, c);\n    float Ull = gridComponentAt(grid, ivec3(U.x, l.y, l.z), count, texLength, c);\n    float UlU = gridComponentAt(grid, ivec3(U.x, l.y, U.z), count, texLength, c);\n    float UUl = gridComponentAt(grid, ivec3(U.x, U.y, l.z), count, texLength, c);\n    float UUU = gridComponentAt(grid, ivec3(U.x, U.y, U.z), count, texLength, c);\n\n    float k1 = l.z == U.z ? lll : (U.z - fIdx.z) * lll + (fIdx.z - l.z) * llU;\n    float k2 = l.z == U.z ? lUl : (U.z - fIdx.z) * lUl + (fIdx.z - l.z) * lUU;\n    float k3 = l.z == U.z ? Ull : (U.z - fIdx.z) * Ull + (fIdx.z - l.z) * UlU;\n    float k4 = l.z == U.z ? UUl : (U.z - fIdx.z) * UUl + (fIdx.z - l.z) * UUU;\n\n    float j1 = l.y == U.y ? k1 : (U.y - fIdx.y) * k1 + (fIdx.y - l.y) * k2;\n    float j2 = l.y == U.y ? k3 : (U.y - fIdx.y) * k3 + (fIdx.y - l.y) * k4;\n\n    return l.x == U.x ? j1 : (U.x - fIdx.x) * j1 + (fIdx.x - l.x) * j2;\n}\n\nvec3 velocityAt(sampler2D grid, vec3 pos) {\n    return vec3(\n        gridComponentInterpolate(grid, pos, u_min, -vec3(0,0.5,0.5), u_count, u_gridTexLength, u_cellSize, 0),\n        gridComponentInterpolate(grid, pos, u_min, -vec3(0.5,0,0.5), u_count, u_gridTexLength, u_cellSize, 1),\n        gridComponentInterpolate(grid, pos, u_min, -vec3(0.5,0.5,0), u_count, u_gridTexLength, u_cellSize, 2)\n    );\n}\n\nvoid main() {\n    int id = int(v_id);\n    int pixel = 2 * (id / 2);\n    int row = pixel / u_particleTexLength;\n    vec2 uv = (vec2(pixel - row * u_particleTexLength, row) + 0.5) / float(u_particleTexLength);\n    vec4 pos = texture2D(u_particles, uv);\n    vec2 velUV = uv + vec2(1.0 / float(u_particleTexLength), 0.0);\n    vec4 vel = texture2D(u_particles, velUV);\n    vec3 current = velocityAt(u_gA, pos.xyz);\n\n    // Each marker represents a volume of fluid. Clip its center half a\n    // particle spacing inside every wall, away from the zero-flux face.\n    vec3 inset = min(vec3(vel.w), 0.5 * (u_max - u_min));\n    vec3 lo = u_min + inset;\n    vec3 hi = u_max - inset;\n\n    if (id == pixel && u_t == 0.0) {\n        val = pos;\n    } else if (id == pixel && u_midpoint) {\n        // Follow the projected velocity field with a midpoint (RK2) step.\n        vec3 mid = clamp(pos.xyz + 0.5 * u_t * current, lo, hi);\n        val = vec4(clamp(pos.xyz + u_t * velocityAt(u_gA, mid), lo, hi), pos.w);\n    } else {\n        // The FLIP increment is sampled at the original particle position.\n        vec3 flip = vel.xyz + (current - velocityAt(u_gOld, pos.xyz));\n        vec3 next = (1.0 - u_smooth) * flip + u_smooth * current;\n        if (id == pixel) {\n            val = vec4(clamp(pos.xyz + u_t * next, lo, hi), pos.w);\n        } else {\n            uv = velUV;\n            val = vec4(next, vel.w);\n        }\n    }\n    gl_Position = vec4(uv * 2.0 - 1.0, 0.0, 1.0);\n    gl_PointSize = 1.0;\n}\n"

/***/ }),
/* 31 */
/***/ (function(module, exports) {

	module.exports = "\nprecision highp float;\n\nvarying vec4 val;\n\nvoid main() {\n    gl_FragColor = val;\n}"

/***/ })
/******/ ]);
