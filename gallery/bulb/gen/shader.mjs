// Generated from bulb/sim.vey by tools/fractal-compiler.mjs
export const sourceHash="eea067c4c698d52df872c54575564127110a77bc960f520e8fc1eecb2f00341d"
export const program={
  "source": "int vyToInt(float x) { if (isnan(x)) return 0; if (x >= 2147483648.0) return 2147483647; if (x <= -2147483648.0) return (-2147483647 - 1); return int(x); }\n\nfloat vySquare(float x) { return x * x; }\n\nfloat vyMix(float a, float b, float t) { return a + (b - a) * t; }\n\nint vyFn3(float vyV0, float vyV1, float vyV2) {\n  int vyV3 = vyToInt(((255.0 * clamp(vyV0, 0.0, 1.0)) + 0.5));\n  int vyV4 = vyToInt(((255.0 * clamp(vyV1, 0.0, 1.0)) + 0.5));\n  int vyV5 = vyToInt(((255.0 * clamp(vyV2, 0.0, 1.0)) + 0.5));\n  return (((vyV3 << (16 & 31)) | (vyV4 << (8 & 31))) | vyV5);\n}\n\nint vyFn2(float vyV0, float vyV1, int vyV2) {\n  float vyV3 = clamp(vyV1, 0.0, 1.0);\n  float vyV4 = clamp((0.41999998688697815 - (0.6299999952316284 * vyV0)), 0.0, 1.0);\n  if ((vyV2 == 1)) {\n    return vyFn3(((0.09000000357627869 + (0.23999999463558197 * vyV4)) + (0.11999999731779099 * vyV3)), ((0.06499999761581421 + (0.11999999731779099 * vyV4)) + (0.05000000074505806 * vyV3)), ((0.0949999988079071 + (0.11999999731779099 * vyV4)) + (0.029999999329447746 * vyV3)));\n  }\n  if ((vyV2 == 2)) {\n    return vyFn3(((0.02500000037252903 + (0.03999999910593033 * vyV4)) + (0.019999999552965164 * vyV3)), ((0.08500000089406967 + (0.20999999344348907 * vyV4)) + (0.10999999940395355 * vyV3)), ((0.10499999672174454 + (0.18000000715255737 * vyV4)) + (0.1899999976158142 * vyV3)));\n  }\n  return vyFn3(((0.03500000014901161 + (0.06400000303983688 * vyV4)) + (0.06700000166893005 * vyV3)), ((0.03400000184774399 + (0.07500000298023224 * vyV4)) + (0.0729999989271164 * vyV3)), ((0.08900000154972076 + (0.1599999964237213 * vyV4)) + (0.11999999731779099 * vyV3)));\n}\n\nfloat vyFn4(float vyV0, float vyV1, float vyV2, int vyV3, float vyV4, float vyV5, int vyV6) {\n  float vyV7 = vyV0;\n  float vyV8 = vyV1;\n  float vyV9 = vyV2;\n  float vyV10 = 1.0;\n  float vyV11 = (((vyV7 * vyV7) + (vyV8 * vyV8)) + (vyV9 * vyV9));\n  float vyV12 = sqrt(max(0.0, (1.0 - (vyV4 * vyV4))));\n  for (int vyI13 = 0; vyI13 < 14; ++vyI13) {\n    int vyV13 = 0 + vyI13;\n    if ((((vyV13 >= vyV6) || (vyV11 > 6.25)) || (vyV11 < 9.9999998245167e-15))) {\n      break;\n    }\n    float vyV14 = sqrt(vyV11);\n    float vyV15 = sqrt(((vyV7 * vyV7) + (vyV8 * vyV8)));\n    float vyV16 = ((vyV15 > 9.99999993922529e-9) ? (vyV7 / vyV15) : 1.0);\n    float vyV17 = ((vyV15 > 9.99999993922529e-9) ? (vyV8 / vyV15) : 0.0);\n    float vyV18 = (vyV9 / vyV14);\n    float vyV19 = (vyV15 / vyV14);\n    float vyV20 = ((vyV16 * vyV16) - (vyV17 * vyV17));\n    float vyV21 = ((2.0 * vyV16) * vyV17);\n    float vyV22 = ((vyV18 * vyV18) - (vyV19 * vyV19));\n    float vyV23 = ((2.0 * vyV18) * vyV19);\n    float vyV24 = ((vyV20 * vyV20) - (vyV21 * vyV21));\n    float vyV25 = ((2.0 * vyV20) * vyV21);\n    float vyV26 = ((vyV22 * vyV22) - (vyV23 * vyV23));\n    float vyV27 = ((2.0 * vyV22) * vyV23);\n    float vyV28 = (vyV11 * vyV11);\n    if ((vyV3 >= 8)) {\n      float vyTmp0 = ((vyV24 * vyV24) - (vyV25 * vyV25));\n      float vyTmp1 = ((2.0 * vyV24) * vyV25);\n      vyV24 = vyTmp0;\n      vyV25 = vyTmp1;\n      float vyTmp2 = ((vyV26 * vyV26) - (vyV27 * vyV27));\n      float vyTmp3 = ((2.0 * vyV26) * vyV27);\n      vyV26 = vyTmp2;\n      vyV27 = vyTmp3;\n      vyV28 = (vyV28 * vyV28);\n    }\n    if (((vyV3 == 6) || (vyV3 == 10))) {\n      float vyTmp4 = ((vyV24 * vyV20) - (vyV25 * vyV21));\n      float vyTmp5 = ((vyV24 * vyV21) + (vyV25 * vyV20));\n      vyV24 = vyTmp4;\n      vyV25 = vyTmp5;\n      float vyTmp6 = ((vyV26 * vyV22) - (vyV27 * vyV23));\n      float vyTmp7 = ((vyV26 * vyV23) + (vyV27 * vyV22));\n      vyV26 = vyTmp6;\n      vyV27 = vyTmp7;\n      vyV28 = (vyV28 * vyV11);\n    }\n    vyV10 = (((float(vyV3) * (vyV28 / vyV14)) * vyV10) + 1.0);\n    vyV7 = (((vyV28 * vyV27) * ((vyV24 * vyV12) - (vyV25 * vyV4))) + vyV0);\n    vyV8 = (((vyV28 * vyV27) * ((vyV25 * vyV12) + (vyV24 * vyV4))) + vyV1);\n    vyV9 = ((vyV28 * vyV26) + vyV2);\n    vyV11 = (((vyV7 * vyV7) + (vyV8 * vyV8)) + (vyV9 * vyV9));\n  }\n  float vyV29 = (((0.25 * log(max(vyV11, 9.9999998245167e-15))) * sqrt(vyV11)) / max(1.0, vyV10));\n  return max(vyV29, (vyV2 - vyV5));\n}\n\nint vyFn5(float vyV0, float vyV1, float vyV2, float vyV3, float vyV4, float vyV5, float vyV6, int vyV7, float vyV8, float vyV9, int vyV10, int vyV11, int vyV12) {\n  int vyV13 = ((vyV12 == 0) ? 6 : 10);\n  float vyV14 = (vyV6 * 1.75);\n  float vyV15 = vyFn4((vyV0 + vyV14), (vyV1 - vyV14), (vyV2 - vyV14), vyV7, vyV8, vyV9, vyV13);\n  float vyV16 = vyFn4((vyV0 - vyV14), (vyV1 - vyV14), (vyV2 + vyV14), vyV7, vyV8, vyV9, vyV13);\n  float vyV17 = vyFn4((vyV0 - vyV14), (vyV1 + vyV14), (vyV2 - vyV14), vyV7, vyV8, vyV9, vyV13);\n  float vyV18 = vyFn4((vyV0 + vyV14), (vyV1 + vyV14), (vyV2 + vyV14), vyV7, vyV8, vyV9, vyV13);\n  float vyV19 = (((vyV15 - vyV16) - vyV17) + vyV18);\n  float vyV20 = ((((-(vyV15)) - vyV16) + vyV17) + vyV18);\n  float vyV21 = ((((-(vyV15)) + vyV16) - vyV17) + vyV18);\n  float vyV22 = (1.0 / max(9.99999993922529e-9, sqrt((((vyV19 * vyV19) + (vyV20 * vyV20)) + (vyV21 * vyV21)))));\n  float vyV23 = (vyV19 * vyV22);\n  float vyV24 = (vyV20 * vyV22);\n  float vyV25 = (vyV21 * vyV22);\n  float vyV26 = (-0.5049999952316284);\n  float vyV27 = 0.746999979019165;\n  float vyV28 = 0.4320000112056732;\n  float vyV29 = clamp((((vyV23 * vyV26) + (vyV24 * vyV27)) + (vyV25 * vyV28)), 0.0, 1.0);\n  float vyV30 = clamp(((((-(vyV23)) * vyV3) - (vyV24 * vyV4)) - (vyV25 * vyV5)), 0.0, 1.0);\n  float vyV31 = vySquare((1.0 - vyV30));\n  float vyV32 = clamp((((vyV23 * 0.8500000238418579) + (vyV24 * 0.05000000074505806)) - (vyV25 * 0.5400000214576721)), 0.0, 1.0);\n  float vyV33 = 1.0;\n  float vyV34 = 1.0;\n  if ((vyV12 != 0)) {\n    float vyV35 = max(0.0012000000569969416, (vyV14 * 2.5));\n    float vyV36 = (vyV0 + (vyV23 * vyV35));\n    float vyV37 = (vyV1 + (vyV24 * vyV35));\n    float vyV38 = (vyV2 + (vyV25 * vyV35));\n    float vyV39 = vyV35;\n    if ((vyV29 > 0.009999999776482582)) {\n      for (int vyI40 = 0; vyI40 < 15; ++vyI40) {\n        int vyV40 = 0 + vyI40;\n        float vyV41 = (vyV36 + (vyV26 * vyV39));\n        float vyV42 = (vyV37 + (vyV27 * vyV39));\n        float vyV43 = (vyV38 + (vyV28 * vyV39));\n        float vyV44 = vyFn4(vyV41, vyV42, vyV43, vyV7, vyV8, vyV9, 7);\n        vyV33 = min(vyV33, ((9.0 * vyV44) / vyV39));\n        if (((vyV33 < 0.03999999910593033) || (vyV39 > 0.800000011920929))) {\n          break;\n        }\n        vyV39 = (vyV39 + min(max(vyV44, vyV35), 0.23999999463558197));\n      }\n    }\n    vyV33 = clamp(vyV33, 0.0, 1.0);\n    float vyV45 = max(0.01600000075995922, (vyV14 * 12.0));\n    float vyV46 = vyFn4((vyV0 + (vyV23 * vyV45)), (vyV1 + (vyV24 * vyV45)), (vyV2 + (vyV25 * vyV45)), vyV7, vyV8, vyV9, 8);\n    float vyV47 = vyFn4((vyV0 + (vyV23 * 0.10999999940395355)), (vyV1 + (vyV24 * 0.10999999940395355)), (vyV2 + (vyV25 * 0.10999999940395355)), vyV7, vyV8, vyV9, 7);\n    vyV34 = ((0.3400000035762787 + (0.4000000059604645 * clamp((vyV46 / vyV45), 0.0, 1.0))) + (0.25999999046325684 * clamp((vyV47 / 0.0949999988079071), 0.0, 1.0)));\n  }\n  float vyV48 = (1.0 / (1.0 + (0.014999999664723873 * float(vyV11))));\n  float vyV49 = ((0.15000000596046448 + (vyV29 * (0.11999999731779099 + (0.9200000166893005 * vyV33)))) * vyV34);\n  float vyV50 = (vyV26 - vyV3);\n  float vyV51 = (vyV27 - vyV4);\n  float vyV52 = (vyV28 - vyV5);\n  float vyV53 = max(0.00009999999747378752, sqrt((((vyV50 * vyV50) + (vyV51 * vyV51)) + (vyV52 * vyV52))));\n  float vyV54 = clamp(((((vyV23 * vyV50) + (vyV24 * vyV51)) + (vyV25 * vyV52)) / vyV53), 0.0, 1.0);\n  float vyV55 = (vySquare(vySquare(vySquare(vySquare(vySquare(vyV54))))) * vyV33);\n  float vyV56 = (0.5 + (0.5 * cos(((((11.0 * vyV1) + (7.0 * vyV0)) - (9.0 * vyV2)) + (1.7000000476837158 * vyV8)))));\n  if ((abs((vyV2 - vyV9)) < (vyV14 * 1.7999999523162842))) {\n    float vyV57 = vyFn4(vyV0, vyV1, vyV2, vyV7, vyV8, 1.600000023841858, 11);\n    vyV56 = (0.5 + (0.5 * cos(((vyV57 * 122.0) + (8.0 * sqrt(((vyV0 * vyV0) + (vyV1 * vyV1))))))));\n  }\n  float vyV58 = clamp(((0.5400000214576721 * vyV56) + (0.46000000834465027 * vyV48)), 0.0, 1.0);\n  float vyV59 = ((vyV10 == 0) ? vyMix(0.25, 0.8899999856948853, vyV58) : ((vyV10 == 1) ? 0.9700000286102295 : vyMix(0.14000000059604645, 0.7200000286102295, vyV58)));\n  float vyV60 = ((vyV10 == 0) ? vyMix(0.2800000011920929, 1.0, vyV58) : ((vyV10 == 1) ? vyMix(0.25, 0.8299999833106995, vyV58) : vyMix(0.4399999976158142, 0.9800000190734863, vyV58)));\n  float vyV61 = ((vyV10 == 0) ? vyMix(0.5699999928474426, 0.4099999964237213, vyV58) : ((vyV10 == 1) ? vyMix(0.10999999940395355, 0.3799999952316284, vyV58) : 0.9300000071525574));\n  float vyV62 = ((0.47999998927116394 * vyV55) + (0.14000000059604645 * vyV31));\n  float vyV63 = (((0.07500000298023224 + (0.3799999952316284 * vyV32)) + (0.17000000178813934 * vyV31)) * vyV48);\n  float vyV64 = (((vyV59 * vyV49) + (vyV63 * 0.5600000023841858)) + vyV62);\n  float vyV65 = (((vyV60 * vyV49) + (vyV63 * 0.5400000214576721)) + vyV62);\n  float vyV66 = (((vyV61 * vyV49) + vyV63) + vyV62);\n  float vyV67 = ((vyV64 * 0.5899999737739563) + (0.49000000953674316 * sqrt(max(0.0, vyV64))));\n  float vyV68 = ((vyV65 * 0.5899999737739563) + (0.49000000953674316 * sqrt(max(0.0, vyV65))));\n  float vyV69 = ((vyV66 * 0.6399999856948853) + (0.4000000059604645 * sqrt(max(0.0, vyV66))));\n  return vyFn3(vyV67, vyV68, vyV69);\n}\n\nint vyFn1(float vyV0, float vyV1, float vyV2, float vyV3, float vyV4, float vyV5, int vyV6, float vyV7, float vyV8, int vyV9, int vyV10) {\n  float vyV11 = (-((((vyV0 * vyV3) + (vyV1 * vyV4)) + (vyV2 * vyV5))));\n  float vyV12 = ((((vyV0 * vyV0) + (vyV1 * vyV1)) + (vyV2 * vyV2)) - (vyV11 * vyV11));\n  float vyV13 = (2.25 - vyV12);\n  if (((vyV13 <= 0.0) || ((vyV11 + 1.5) < 0.0))) {\n    return vyFn2(vyV4, (0.41999998688697815 / max(0.10000000149011612, vyV12)), vyV9);\n  }\n  float vyV14 = sqrt(vyV13);\n  float vyV15 = max(0.0, (vyV11 - vyV14));\n  float vyV16 = (vyV11 + vyV14);\n  bool vyV17 = (vyV10 == 0);\n  int vyV18 = (vyV17 ? 6 : 12);\n  float vyV19 = (vyV17 ? 0.0012499999720603228 : 0.00033999999868683517);\n  float vyV20 = 1.0;\n  for (int vyI21 = 0; vyI21 < 110; ++vyI21) {\n    int vyV21 = 0 + vyI21;\n    if (((vyV15 > vyV16) || (vyV17 && (vyV21 >= 45)))) {\n      break;\n    }\n    float vyV22 = (vyV0 + (vyV15 * vyV3));\n    float vyV23 = (vyV1 + (vyV15 * vyV4));\n    float vyV24 = (vyV2 + (vyV15 * vyV5));\n    float vyV25 = max(0.000035000000934815034, (vyV15 * vyV19));\n    float vyV26 = vyFn4(vyV22, vyV23, vyV24, vyV6, vyV7, vyV8, vyV18);\n    if ((vyV26 <= vyV25)) {\n      return vyFn5(vyV22, vyV23, vyV24, vyV3, vyV4, vyV5, vyV25, vyV6, vyV7, vyV8, vyV9, vyV21, vyV10);\n    }\n    vyV20 = min(vyV26, vyV20);\n    vyV15 = (vyV15 + (vyV26 * 0.8799999952316284));\n  }\n  return vyFn2(vyV4, ((0.41999998688697815 / max(0.10000000149011612, vyV12)) + (0.3199999928474426 / (1.0 + (29.0 * vyV20)))), vyV9);\n}\n\nint vyEntry(float vyV0, float vyV1, float vyV2, float vyV3, float vyV4, float vyV5, float vyV6, float vyV7, float vyV8, float vyV9, int vyV10, float vyV11, float vyV12, int vyV13, int vyV14) {\n  float vyV15 = (vyV0 * vyV9);\n  float vyV16 = (vyV1 * vyV9);\n  float vyV17 = (1.0 / sqrt(((1.0 + (vyV15 * vyV15)) + (vyV16 * vyV16))));\n  float vyV18 = (((vyV6 * vyV15) - (vyV5 * (vyV8 + (vyV7 * vyV16)))) * vyV17);\n  float vyV19 = (((vyV8 * vyV16) - vyV7) * vyV17);\n  float vyV20 = ((((-(vyV5)) * vyV15) - (vyV6 * (vyV8 + (vyV7 * vyV16)))) * vyV17);\n  return vyFn1(vyV2, vyV3, vyV4, vyV18, vyV19, vyV20, vyV10, vyV11, vyV12, vyV13, vyV14);\n}\n",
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
      "name": "ox",
      "type": "real",
      "glsl": "float"
    },
    {
      "name": "oy",
      "type": "real",
      "glsl": "float"
    },
    {
      "name": "oz",
      "type": "real",
      "glsl": "float"
    },
    {
      "name": "yawS",
      "type": "real",
      "glsl": "float"
    },
    {
      "name": "yawC",
      "type": "real",
      "glsl": "float"
    },
    {
      "name": "pitchS",
      "type": "real",
      "glsl": "float"
    },
    {
      "name": "pitchC",
      "type": "real",
      "glsl": "float"
    },
    {
      "name": "fov",
      "type": "real",
      "glsl": "float"
    },
    {
      "name": "power",
      "type": "int",
      "glsl": "int"
    },
    {
      "name": "twist",
      "type": "real",
      "glsl": "float"
    },
    {
      "name": "cut",
      "type": "real",
      "glsl": "float"
    },
    {
      "name": "theme",
      "type": "int",
      "glsl": "int"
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
  "functions": 6
}
