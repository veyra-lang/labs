// Generated from coral/sim.vey by tools/fractal-compiler.mjs
export const sourceHash="48ac14e9ccbefde61776d67f2fc936bdd1f74caf8b50b0910e8a124dd105efaa"
export const program={
  "source": "float vySquare(float x) { return x * x; }\n\nfloat vySmooth(float x) { float t = clamp(x, 0.0, 1.0); return t * t * (3.0 - 2.0 * t); }\n\nfloat vyMix(float a, float b, float t) { return a + (b - a) * t; }\n\nint vyToInt(float x) { if (isnan(x)) return 0; if (x >= 2147483648.0) return 2147483647; if (x <= -2147483648.0) return (-2147483647 - 1); return int(x); }\n\nfloat vyFn1(float vyV0, float vyV1, float vyV2, float vyV3, int vyV4, int vyV5) {\n  float vyV6 = ((vyV4 == 1) ? vyV2 : vyV0);\n  float vyV7 = ((vyV4 == 1) ? vyV3 : vyV1);\n  if ((vyV4 == 0)) {\n    float vyV8 = (vySquare((vyV6 - 0.25)) + vySquare(vyV7));\n    if (((vyV8 * ((vyV8 + vyV6) - 0.25)) <= (0.25 * vySquare(vyV7)))) {\n      return (-1.0);\n    }\n    if (((vySquare((vyV6 + 1.0)) + vySquare(vyV7)) <= 0.0625)) {\n      return (-1.0);\n    }\n  }\n  float vyV9 = ((vyV4 == 1) ? vyV0 : 0.0);\n  float vyV10 = ((vyV4 == 1) ? vyV1 : 0.0);\n  for (int vyI11 = 0; vyI11 < 2048; ++vyI11) {\n    int vyV11 = 0 + vyI11;\n    if ((vyV11 >= vyV5)) {\n      break;\n    }\n    float vyV12 = (((vyV9 * vyV9) - (vyV10 * vyV10)) + vyV6);\n    vyV10 = (((2.0 * vyV9) * vyV10) + vyV7);\n    vyV9 = vyV12;\n    float vyV13 = ((vyV9 * vyV9) + (vyV10 * vyV10));\n    if ((vyV13 > 256.0)) {\n      return max(0.0, (float((vyV11 + 3)) - log2(log2(vyV13))));\n    }\n  }\n  return (-1.0);\n}\n\nint vyFn3(int vyV0, int vyV1, float vyV2) {\n  float vyV3 = vySmooth(vyV2);\n  float vyV4 = vyMix(float((vyV0 >> (16 & 31))), float((vyV1 >> (16 & 31))), vyV3);\n  float vyV5 = vyMix(float(((vyV0 >> (8 & 31)) & 255)), float(((vyV1 >> (8 & 31)) & 255)), vyV3);\n  float vyV6 = vyMix(float((vyV0 & 255)), float((vyV1 & 255)), vyV3);\n  return (((vyToInt((vyV4 + 0.5)) << (16 & 31)) | (vyToInt((vyV5 + 0.5)) << (8 & 31))) | vyToInt((vyV6 + 0.5)));\n}\n\nint vyFn2(float vyV0, int vyV1, float vyV2) {\n  if ((vyV0 < 0.0)) {\n    return ((vyV1 == 1) ? 1116965 : 398889);\n  }\n  float vyV3 = (fract((((0.19699999690055847 * log2((vyV0 + 1.0))) + (0.020999999716877937 * vyV0)) + vyV2)) * 7.0);\n  bool vyV4 = (vyV1 == 1);\n  bool vyV5 = (vyV1 == 2);\n  int vyV6 = (vyV4 ? 1772855 : (vyV5 ? 335650 : 598847));\n  int vyV7 = (vyV4 ? 4404605 : (vyV5 ? 1200201 : 1461613));\n  int vyV8 = (vyV4 ? 8743633 : (vyV5 ? 4101760 : 2399391));\n  int vyV9 = (vyV4 ? 15700408 : (vyV5 ? 14863469 : 16756342));\n  int vyV10 = (vyV4 ? 16773323 : (vyV5 ? 16382424 : 16774606));\n  int vyV11 = (vyV4 ? 12380671 : (vyV5 ? 8770741 : 16149841));\n  int vyV12 = (vyV4 ? 3365277 : (vyV5 ? 2188913 : 7812187));\n  if ((vyV3 < 1.0)) {\n    return vyFn3(vyV6, vyV7, vyV3);\n  }\n  if ((vyV3 < 2.0)) {\n    return vyFn3(vyV7, vyV8, (vyV3 - 1.0));\n  }\n  if ((vyV3 < 3.0)) {\n    return vyFn3(vyV8, vyV9, (vyV3 - 2.0));\n  }\n  if ((vyV3 < 4.0)) {\n    return vyFn3(vyV9, vyV10, (vyV3 - 3.0));\n  }\n  if ((vyV3 < 5.0)) {\n    return vyFn3(vyV10, vyV11, (vyV3 - 4.0));\n  }\n  if ((vyV3 < 6.0)) {\n    return vyFn3(vyV11, vyV12, (vyV3 - 5.0));\n  }\n  return vyFn3(vyV12, vyV6, (vyV3 - 6.0));\n}\n\nint vyEntry(float vyV0, float vyV1, float vyV2, float vyV3, float vyV4, float vyV5, float vyV6, int vyV7, int vyV8, int vyV9, float vyV10, int vyV11) {\n  int vyV12 = ((vyV11 == 0) ? min(vyV8, 220) : vyV8);\n  float vyV13 = vyFn1((vyV2 + (vyV0 * vyV4)), (vyV3 + (vyV1 * vyV4)), vyV5, vyV6, vyV7, vyV12);\n  return vyFn2(vyV13, vyV9, vyV10);\n}\n",
  "entry": "vyEntry",
  "parameters": [
    {
      "name": "x",
      "type": "real",
      "glsl": "float"
    },
    {
      "name": "y",
      "type": "real",
      "glsl": "float"
    },
    {
      "name": "centerX",
      "type": "real",
      "glsl": "float"
    },
    {
      "name": "centerY",
      "type": "real",
      "glsl": "float"
    },
    {
      "name": "span",
      "type": "real",
      "glsl": "float"
    },
    {
      "name": "cx",
      "type": "real",
      "glsl": "float"
    },
    {
      "name": "cy",
      "type": "real",
      "glsl": "float"
    },
    {
      "name": "julia",
      "type": "int",
      "glsl": "int"
    },
    {
      "name": "budget",
      "type": "int",
      "glsl": "int"
    },
    {
      "name": "palette",
      "type": "int",
      "glsl": "int"
    },
    {
      "name": "phase",
      "type": "real",
      "glsl": "float"
    },
    {
      "name": "quality",
      "type": "int",
      "glsl": "int"
    }
  ],
  "result": "int",
  "glslResult": "int",
  "precision": "highp",
  "narrowed": false,
  "functions": 4
}
