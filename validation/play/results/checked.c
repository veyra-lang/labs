#include <stdint.h>
#include <stdlib.h>
#include <stdio.h>
#include <string.h>
#include <errno.h>
#include <math.h>
typedef int32_t I;typedef uint32_t U;typedef float F;typedef double D;
_Static_assert(sizeof(F)==4 && sizeof(D)==8 && (-2>>1)==-1,"Unsupported numeric representation");
static I vy_site,vy_row,vy_col;
static _Noreturn void stopped(int n,int row,int col){
const char *why=n==6?"invalid collection access or insufficient capacity":n==7?"empty random range, expected lo < hi":n==8?"too many digits or zero divisor":n==10?"integer result out of range":"recursive call limit reached";
fprintf(stderr,"V%d at line %d, column %d: %s\n",2999+n,row,col,why);exit(1);}
static _Noreturn void stop(int n){if(n==5&&vy_site)stopped(vy_site,vy_row,vy_col);fprintf(stderr,"Veyra trap %d\n",n);exit(1);}
#define VY_FIT(name,args,value) static I name(args,int row,int col){int64_t x=value;if(x<INT32_MIN||x>INT32_MAX)stopped(10,row,col);return (I)x;}
#define VY_PAIR I a,I b
VY_FIT(addI,VY_PAIR,(int64_t)a+b)
VY_FIT(subI,VY_PAIR,(int64_t)a-b)
VY_FIT(mulI,VY_PAIR,(int64_t)a*b)
VY_FIT(negI,I a,-(int64_t)a)
VY_FIT(absI,I a,a<0?-(int64_t)a:a)
VY_FIT(cutI,D a,a>-2147483649.&&a<2147483648.?(int64_t)a:INT64_MAX)
VY_FIT(byteI,I a,(U)a>255?INT64_MAX:a)
static I indexOf(I a,U n){if((U)a>=n)stop(1);return a;}
static I divide(I a,I b){if(!b||(a==INT32_MIN&&b==-1))stop(2);return a/b;}
static I remain(I a,I b){if(!b)stop(2);return b==-1?0:a%b;}
#if defined(__aarch64__) && defined(__ARM_NEON) && (defined(__clang__) || defined(__GNUC__))
static I toInt(D a){I x;__asm__("fcvtzs %w0,%d1":"=r"(x):"w"(a));return x;}
#else
static I toInt(D a){return isnan(a)?0:a>=2147483647.?INT32_MAX:a<=-2147483648.?INT32_MIN:(I)a;}
#endif
static I iabs(I a){return a<0?(I)(0u-(U)a):a;}
static I low(I a,I b){return a<b?a:b;}static I high(I a,I b){return a>b?a:b;}
#ifndef __has_builtin
#define __has_builtin(x) 0
#endif
#if __has_builtin(__builtin_elementwise_minimum) && __has_builtin(__builtin_elementwise_maximum)
static D fLow(D a,D b){return __builtin_elementwise_minimum(a,b);}
static F rLow(F a,F b){return __builtin_elementwise_minimum(a,b);}
static D fHigh(D a,D b){return __builtin_elementwise_maximum(a,b);}
static F rHigh(F a,F b){return __builtin_elementwise_maximum(a,b);}
#elif defined(__aarch64__) && defined(__ARM_NEON) && (defined(__clang__) || defined(__GNUC__))
static D fLow(D a,D b){D c;__asm__("fmin %d0,%d1,%d2":"=w"(c):"w"(a),"w"(b));return c;}
static F rLow(F a,F b){F c;__asm__("fmin %s0,%s1,%s2":"=w"(c):"w"(a),"w"(b));return c;}
static D fHigh(D a,D b){D c;__asm__("fmax %d0,%d1,%d2":"=w"(c):"w"(a),"w"(b));return c;}
static F rHigh(F a,F b){F c;__asm__("fmax %s0,%s1,%s2":"=w"(c):"w"(a),"w"(b));return c;}
#else
static D fLow(D a,D b){return isnan(a)||isnan(b)?NAN:a==b?(signbit(a)?a:b):a<b?a:b;}
static F rLow(F a,F b){return isnan(a)||isnan(b)?NAN:a==b?(signbit(a)?a:b):a<b?a:b;}
static D fHigh(D a,D b){return isnan(a)||isnan(b)?NAN:a==b?(signbit(a)?b:a):a>b?a:b;}
static F rHigh(F a,F b){return isnan(a)||isnan(b)?NAN:a==b?(signbit(a)?b:a):a>b?a:b;}
#endif
#if defined(__aarch64__) && (defined(__clang__) || defined(__GNUC__))
static D vyEven(D a){D b;__asm__("frintn %d0,%d1":"=w"(b):"w"(a));return b;}
static F vyEvenF(F a){F b;__asm__("frintn %s0,%s1":"=w"(b):"w"(a));return b;}
#elif defined(__SSE4_1__) && __has_builtin(__builtin_roundeven) && __has_builtin(__builtin_roundevenf)
static D vyEven(D a){return __builtin_roundeven(a);}
static F vyEvenF(F a){return __builtin_roundevenf(a);}
#else
static D vyEven(D a){if(!(fabs(a)<0x1p52))return a;D i=trunc(a),r=fabs(a-i);return r>.5||(r==.5&&((int64_t)i&1))?i+copysign(1.,a):i;}
static F vyEvenF(F a){return (F)vyEven(a);}
#endif
static I top(U a){return a?__builtin_clz(a):32;}static I bottom(U a){return a?__builtin_ctz(a):32;}
static I bitsOf(F a){I b;memcpy(&b,&a,4);return b;}static F fromInt(I a){F b;memcpy(&b,&a,4);return b;}
static I a0[128];
static F a1[128];
static F a2[128];
static F a3[128];
static F a4[128];
static F a5[128];
static F a6[128];
static F a7[128];
static I a8[128];
static I a9[128];
static F a10[128];
static F a11[128];
static F a12[128];
static F a13[128];
static F a14[128];
static F a15[3];
static F a16[3];
static F a17[3];
static F a18[3];
static F a19[3];
static F a20[3];
static F a21[3];
static F a22[3];
static I g0=0;
static I g1=0;
static I g2=0;
static I g3=42;
static F g4=0x0.0000000000000p-1022f;
static F g5=0x0.0000000000000p-1022f;
static F g6=0x0.0000000000000p-1022f;
static F g7=0x0.0000000000000p-1022f;
static F g8=0x0.0000000000000p-1022f;
static F g9=0x1.8000000000000p5f;
static F g10=0x1.0000000000000p0f;
static I g11=0;
static I g12=3;
static I g13=0;
static I g14=0;
static I g15=0;
static I g16=0;
typedef struct{F m0;F m1;}R30;
static I f0(I v0,I v1);
static I f1(I v0);
static I f2(I v0);
static F f3(I v0);
static F f4(I v0);
static void f5(I v0,F v1,F v2,F v3,F v4,F v5);
static void f6(void);
static void f7(I v0);
static R30 f8(F v0,F v1);
static void f9(void);
static R30 f10(F v0,F v1,F v2,I v3,F v4);
static void f11(void);
static void f12(I v0);
static I f13(I v0);
static I f14(F v0,F v1,F v2);
static void f15(I v0);
static F f16(I v0,I v1);
static void f17(I v0);
static void f18(I v0);
static I f0(I v0,I v1){
I v2;v2=v0&v1;I v3;v3=0;I v4;v4=v2!=v3;return v4;stop(4);}
static I f1(I v0){
I v1;v1=1024;I v2;v2=v0&v1;I v3;v3=0;I v4;v4=v2!=v3;return v4;stop(4);}
static I f2(I v0){
I v1;v1=3072;I v2;v2=v0&v1;I v3;v3=3072;I v4;v4=v2==v3;return v4;stop(4);}
static F f3(I v0){
I v1;v1=12;I v2;v2=(I)((U)v0>>(v1&31));I v3;v3=1023;I v4;v4=v2&v3;F v5;v5=(F)(v4);F v6;v6=0x1.e000000000000p9f;F v7;v7=v5*v6;F v8;v8=0x1.ff80000000000p9f;F v9;v9=v7/v8;return v9;stop(4);}
static F f4(I v0){
I v1;v1=22;I v2;v2=(I)((U)v0>>(v1&31));F v3;v3=(F)(v2);F v4;v4=0x1.0e00000000000p9f;F v5;v5=v3*v4;F v6;v6=0x1.ff80000000000p9f;F v7;v7=v5/v6;return v7;stop(4);}
static void f5(I v0,F v1,F v2,F v3,F v4,F v5){
I v6;I v7;v7=g2;I v8;v8=127;I v9;v9=v7&v8;v6=v9;
I v10;v10=g0;a8[v6]=v10;
a9[v6]=v0;
a10[v6]=v1;
a11[v6]=v2;
a12[v6]=v3;
a13[v6]=v4;
a14[v6]=v5;
I v11;v11=g2;I v12;v12=1;I v13;v13=addI(v11,v12,56,15);g2=v13;
}
static void f6(void){
I v0;v0=0;g0=v0;
I v1;v1=0;g2=v1;
I v2;v2=5;g1=v2;
I v3;v3=0;I v4;v4=1;a0[v3]=v4;
I v5;v5=0;F v6;v6=0x1.b800000000000p7f;a1[v5]=v6;
I v7;v7=0;F v8;v8=0x1.2c00000000000p7f;a2[v7]=v8;
I v9;v9=0;F v10;v10=0x1.0000000000000p0f;a3[v9]=v10;
I v11;v11=0;F v12;v12=0x1.0000000000000p0f;a4[v11]=v12;
I v13;v13=0;F v14;v14=0x1.7000000000000p5f;a5[v13]=v14;
I v15;v15=0;F v16;v16=0x0.0000000000000p-1022f;a6[v15]=v16;
I v17;v17=0;F v18;v18=0x0.0000000000000p-1022f;a7[v17]=v18;
I v19;v19=1;I v20;v20=1;a0[v19]=v20;
I v21;v21=1;F v22;v22=0x1.d600000000000p8f;a1[v21]=v22;
I v23;v23=1;F v24;v24=0x1.1300000000000p8f;a2[v23]=v24;
I v25;v25=1;F v26;v26=0x1.0000000000000p0f;a3[v25]=v26;
I v27;v27=1;F v28;v28=0x1.0000000000000p0f;a4[v27]=v28;
I v29;v29=1;F v30;v30=0x1.f000000000000p5f;a5[v29]=v30;
I v31;v31=1;F v32;v32=0x0.0000000000000p-1022f;a6[v31]=v32;
I v33;v33=1;F v34;v34=0x0.0000000000000p-1022f;a7[v33]=v34;
I v35;v35=2;I v36;v36=1;a0[v35]=v36;
I v37;v37=2;F v38;v38=0x1.6f80000000000p9f;a1[v37]=v38;
I v39;v39=2;F v40;v40=0x1.1800000000000p7f;a2[v39]=v40;
I v41;v41=2;F v42;v42=0x1.0000000000000p0f;a3[v41]=v42;
I v43;v43=2;F v44;v44=0x1.0000000000000p0f;a4[v43]=v44;
I v45;v45=2;F v46;v46=0x1.9000000000000p5f;a5[v45]=v46;
I v47;v47=2;F v48;v48=0x0.0000000000000p-1022f;a6[v47]=v48;
I v49;v49=2;F v50;v50=0x0.0000000000000p-1022f;a7[v49]=v50;
I v51;v51=3;I v52;v52=1;a0[v51]=v52;
I v53;v53=3;F v54;v54=0x1.f400000000000p7f;a1[v53]=v54;
I v55;v55=3;F v56;v56=0x1.9000000000000p8f;a2[v55]=v56;
I v57;v57=3;F v58;v58=0x1.0000000000000p0f;a3[v57]=v58;
I v59;v59=3;F v60;v60=0x1.0000000000000p0f;a4[v59]=v60;
I v61;v61=3;F v62;v62=0x1.b000000000000p5f;a5[v61]=v62;
I v63;v63=3;F v64;v64=0x0.0000000000000p-1022f;a6[v63]=v64;
I v65;v65=3;F v66;v66=0x0.0000000000000p-1022f;a7[v65]=v66;
I v67;v67=4;I v68;v68=1;a0[v67]=v68;
I v69;v69=4;F v70;v70=0x1.6800000000000p9f;a1[v69]=v70;
I v71;v71=4;F v72;v72=0x1.9000000000000p8f;a2[v71]=v72;
I v73;v73=4;F v74;v74=0x1.0000000000000p0f;a3[v73]=v74;
I v75;v75=4;F v76;v76=0x1.0000000000000p0f;a4[v75]=v76;
I v77;v77=4;F v78;v78=0x1.6000000000000p5f;a5[v77]=v78;
I v79;v79=4;F v80;v80=0x0.0000000000000p-1022f;a6[v79]=v80;
I v81;v81=4;F v82;v82=0x0.0000000000000p-1022f;a7[v81]=v82;
f11();
}
static void f7(I v0){
I v1;v1=g14;I v2;v2=toInt(v1);I v3;v3=1;I v4;v4=v2==v3;I v5;if(v4){
I v6;v6=1;v5=v6;}else{
I v7;v7=g14;I v8;v8=toInt(v7);I v9;v9=2;I v10;v10=v8==v9;v5=v10;}
if(v5){
return;
}

I v11;v11=g0;I v12;v12=1;I v13;v13=addI(v11,v12,113,14);g0=v13;
f18(v0);
}
static R30 f8(F v0,F v1){
F v2;F v3;v2=v0;v3=v1;
F v4;F v5;v5=v2*v2;F v6;v6=v3*v3;F v7;v7=v5+v6;F v8;v8=sqrtf(v7);v4=v8;
F v9;F v10;F v11;v11=0x1.0000000000000p0f;I v12;v12=v4>v11;if(v12){
F v13;v13=v2/v4;v9=v13;F v14;v14=v3/v4;v10=v14;}else{
v9=v2;v10=v3;}
return (R30){v9,v10};
stop(4);}
static void f9(void){
F v0;F v1;F v2;v2=0x0.0000000000000p-1022f;v0=v2;F v3;v3=0x0.0000000000000p-1022f;v1=v3;g6=v0;g7=v1;
}
static R30 f10(F v0,F v1,F v2,I v3,F v4){
I v5;v5=!(v3);I v6;v6=!(v5);v3=v6;F v7;F v8;F v9;F v10;R30 v11;v11=f8(v0,v1);v9=v11.m0;v10=v11.m1;F v12;v12=v9*v2;v7=v12;F v13;v13=v10*v2;v8=v13;
if(v3){
F v14;F v15;F v16;v16=0x1.8000000000000p1f;F v17;v17=v7*v16;v14=v17;F v18;v18=v8*v16;v15=v18;g6=v14;g7=v15;
}

F v19;F v20;F v21;v21=g6;F v22;v22=v21;F v23;v23=v7-v22;F v24;v24=v23*v4;F v25;v25=v22+v24;v19=v25;F v26;v26=g7;F v27;v27=v26;F v28;v28=v8-v27;F v29;v29=v28*v4;F v30;v30=v27+v29;v20=v30;g6=v19;g7=v20;
F v31;F v32;F v33;v33=g6;v31=v33;F v34;v34=g7;v32=v34;return (R30){v31,v32};
stop(4);}
static void f11(void){
F v0;v0=0x1.e000000000000p8f;g4=v0;
F v1;v1=0x1.c200000000000p8f;g5=v1;
f9();
F v2;v2=0x0.0000000000000p-1022f;g8=v2;
I v3;I v4;I v5;v5=0;v3=v5;I v6;v6=0;v4=v6;g11=v3;g14=v4;
I v7;v7=3;g12=v7;
I v8;I v9;I v10;v10=0;v8=v10;I v11;v11=60;v9=v11;g15=v8;g16=v9;
I v12;v12=45;g13=v12;
I v13;I v14;I v15;v15=0;v13=v15;I v16;v16=3;v14=v16;for(;;){
I v17;v17=v13>=v14;if(v17)break;
{f12(v13);
}next1:;
I v18;v18=1;I v19;v19=(I)((U)v13+v18);v13=v19;}

I v20;I v21;I v22;v22=0;v20=v22;I v23;v23=3;v21=v23;for(;;){
I v24;v24=v20>=v21;if(v24)break;
{F v25;v25=0x1.4000000000000p7f;F v26;v26=0x1.4000000000000p8f;F v27;v27=(F)(v20);F v28;v28=v26*v27;F v29;v29=v25+v28;a18[v20]=v29;
F v30;v30=0x1.6800000000000p6f;a19[v20]=v30;
F v31;v31=0x0.0000000000000p-1022f;a20[v20]=v31;
F v32;v32=0x0.0000000000000p-1022f;a21[v20]=v32;
F v33;v33=0x1.0000000000000p6f;a22[v20]=v33;
}next2:;
I v34;v34=1;I v35;v35=(I)((U)v20+v34);v20=v35;}

}
static void f12(I v0){
I v1;I v2;I v3;v3=0;v1=v3;I v4;v4=40;v2=v4;for(;;){
I v5;v5=v1>=v2;if(v5)break;
{I v6;v6=indexOf(v0,3);F v7;v7=0x1.e000000000000p5f;F v8;v8=v7;F v9;v9=0x1.c200000000000p9f;F v10;v10=v9-v8;I v11;I v12;v12=g3;I v13;v13=747796405;I v14;v14=(I)((U)v12*v13);I v15;v15=1403630843;I v16;v16=(I)((U)v14-v15);v11=v16;g3=v11;I v17;v17=28;I v18;v18=(I)((U)v11>>(v17&31));I v19;v19=4;I v20;v20=(I)((U)v18+v19);I v21;v21=(I)((U)v11>>(v20&31));I v22;v22=v21^v11;I v23;v23=277803737;I v24;v24=(I)((U)v22*v23);v11=v24;I v25;v25=22;I v26;v26=(I)((U)v11>>(v25&31));I v27;v27=v11^v26;I v28;v28=8;I v29;v29=(I)((U)v27>>(v28&31));F v30;v30=(F)(v29);F v31;v31=0x1.0000000000000p-24f;F v32;v32=v30*v31;F v33;v33=v10*v32;F v34;v34=v8+v33;a15[v6]=v34;
I v35;v35=indexOf(v0,3);F v36;v36=0x1.1800000000000p6f;F v37;v37=v36;F v38;v38=0x1.ea00000000000p8f;F v39;v39=v38-v37;I v40;I v41;v41=g3;I v42;v42=747796405;I v43;v43=(I)((U)v41*v42);I v44;v44=1403630843;I v45;v45=(I)((U)v43-v44);v40=v45;g3=v40;I v46;v46=28;I v47;v47=(I)((U)v40>>(v46&31));I v48;v48=4;I v49;v49=(I)((U)v47+v48);I v50;v50=(I)((U)v40>>(v49&31));I v51;v51=v50^v40;I v52;v52=277803737;I v53;v53=(I)((U)v51*v52);v40=v53;I v54;v54=22;I v55;v55=(I)((U)v40>>(v54&31));I v56;v56=v40^v55;I v57;v57=8;I v58;v58=(I)((U)v56>>(v57&31));F v59;v59=(F)(v58);F v60;v60=0x1.0000000000000p-24f;F v61;v61=v59*v60;F v62;v62=v39*v61;F v63;v63=v37+v62;a16[v35]=v63;
I v64;v64=indexOf(v0,3);F v65;v65=a15[v64];I v66;v66=indexOf(v0,3);F v67;v67=a16[v66];F v68;v68=0x1.a000000000000p4f;I v69;v69=f14(v65,v67,v68);I v70;if(v69){
I v71;v71=f13(v0);v70=v71;}else{
I v72;v72=0;v70=v72;}
if(v70){
return;
}

}next3:;
I v73;v73=1;I v74;v74=(I)((U)v1+v73);v1=v74;}

}
static I f13(I v0){
I v1;v1=indexOf(v0,3);F v2;v2=a15[v1];F v3;v3=g4;F v4;v4=v2-v3;F v5;v5=v4*v4;I v6;v6=indexOf(v0,3);F v7;v7=a16[v6];F v8;v8=g5;F v9;v9=v7-v8;F v10;v10=v9*v9;F v11;v11=v5+v10;F v12;v12=0x1.e000000000000p6f;F v13;v13=v12*v12;I v14;v14=v11<v13;if(v14){
I v15;v15=0;return v15;
}

I v16;I v17;I v18;v18=0;v16=v18;I v19;v19=3;v17=v19;for(;;){
I v20;v20=v16>=v17;if(v20)break;
{I v21;v21=v16!=v0;I v22;if(v21){
I v23;v23=indexOf(v0,3);F v24;v24=a15[v23];F v25;v25=a15[v16];F v26;v26=v24-v25;F v27;v27=v26*v26;I v28;v28=indexOf(v0,3);F v29;v29=a16[v28];F v30;v30=a16[v16];F v31;v31=v29-v30;F v32;v32=v31*v31;F v33;v33=v27+v32;F v34;v34=0x1.6800000000000p6f;F v35;v35=v34*v34;I v36;v36=v33<v35;v22=v36;}else{
I v37;v37=0;v22=v37;}
if(v22){
I v38;v38=0;return v38;
}

}next4:;
I v39;v39=1;I v40;v40=(I)((U)v16+v39);v16=v40;}

I v41;v41=1;return v41;
stop(4);}
static I f14(F v0,F v1,F v2){
I v3;I v4;I v5;v5=0;v3=v5;I v6;v6=g1;v4=v6;for(;;){
I v7;v7=v3>=v4;if(v7)break;
{I v8;v8=indexOf(v3,128);F v9;v9=a1[v8];F v10;v10=v0-v9;F v11;v11=v10*v10;I v12;v12=indexOf(v3,128);F v13;v13=a2[v12];F v14;v14=v1-v13;F v15;v15=v14*v14;F v16;v16=v11+v15;I v17;v17=indexOf(v3,128);F v18;v18=a5[v17];F v19;v19=v18+v2;F v20;v20=v19*v19;I v21;v21=v16<v20;if(v21){
I v22;v22=0;return v22;
}

}next5:;
I v23;v23=1;I v24;v24=(I)((U)v3+v23);v3=v24;}

I v25;v25=1;return v25;
stop(4);}
static void f15(I v0){
F v1;I v2;v2=2;I v3;v3=f0(v0,v2);F v4;v4=(F)(v3);I v5;v5=1;I v6;v6=f0(v0,v5);F v7;v7=(F)(v6);F v8;v8=v4-v7;v1=v8;
F v9;I v10;v10=8;I v11;v11=f0(v0,v10);F v12;v12=(F)(v11);I v13;v13=4;I v14;v14=f0(v0,v13);F v15;v15=(F)(v14);F v16;v16=v12-v15;v9=v16;
I v17;v17=0;I v18;v18=g15;I v19;v19=1;I v20;v20=subI(v18,v19,239,24);I v21;v21=high(v17,v20);g15=v21;
I v22;I v23;v23=g15;I v24;v24=0;I v25;v25=v23==v24;I v26;if(v25){
F v27;v27=0x0.0000000000000p-1022f;I v28;v28=v1!=v27;I v29;if(v28){
I v30;v30=1;v29=v30;}else{
F v31;v31=0x0.0000000000000p-1022f;I v32;v32=v9!=v31;v29=v32;}
v26=v29;}else{
I v33;v33=0;v26=v33;}
I v34;if(v26){
I v35;v35=16;I v36;v36=f0(v0,v35);v34=v36;}else{
I v37;v37=0;v34=v37;}
v22=v34;
if(v22){
I v38;v38=60;g15=v38;
I v39;v39=g16;I v40;v40=20;I v41;v41=high(v39,v40);g16=v41;
I v42;v42=2;F v43;v43=g4;F v44;v44=g5;f5(v42,v43,v44,0x1.0000000000000p0f,0x0.0000000000000p-1022f,0x0.0000000000000p-1022f);
}

F v45;F v46;F v47;v47=0x1.ae00000000000p7f;I v48;v48=g15;I v49;v49=45;I v50;v50=v48>v49;F v51;if(v50){
F v52;v52=0x1.99999a0000000p-5f;v51=v52;}else{
F v53;v53=0x1.47ae140000000p-3f;v51=v53;}
R30 v54;v54=f10(v1,v9,v47,v22,v51);v45=v54.m0;v46=v54.m1;
F v55;v55=g4;F v56;v56=0x1.1111120000000p-6f;F v57;v57=v45*v56;F v58;v58=v55+v57;g4=v58;
F v59;v59=g5;F v60;v60=0x1.1111120000000p-6f;F v61;v61=v46*v60;F v62;v62=v59+v61;g5=v62;
I v63;I v64;I v65;v65=0;v63=v65;I v66;v66=g1;v64=v66;for(;;){
I v67;v67=v63>=v64;if(v67)break;
{F v68;F v69;v69=g4;I v70;v70=indexOf(v63,128);F v71;v71=a1[v70];F v72;v72=v69-v71;v68=v72;
F v73;F v74;v74=g5;I v75;v75=indexOf(v63,128);F v76;v76=a2[v75];F v77;v77=v74-v76;v73=v77;
F v78;I v79;v79=indexOf(v63,128);F v80;v80=a5[v79];F v81;v81=0x1.8000000000000p3f;F v82;v82=v80+v81;v78=v82;
F v83;F v84;v84=v68*v68;F v85;v85=v73*v73;F v86;v86=v84+v85;v83=v86;
F v87;v87=v78*v78;I v88;v88=v83<v87;I v89;if(v88){
F v90;v90=0x1.47ae140000000p-7f;I v91;v91=v83>v90;v89=v91;}else{
I v92;v92=0;v89=v92;}
if(v89){
F v93;F v94;v94=sqrtf(v83);F v95;v95=v78/v94;v93=v95;
I v96;v96=indexOf(v63,128);F v97;v97=a1[v96];F v98;v98=v68*v93;F v99;v99=v97+v98;g4=v99;
I v100;v100=indexOf(v63,128);F v101;v101=a2[v100];F v102;v102=v73*v93;F v103;v103=v101+v102;g5=v103;
}

}next6:;
I v104;v104=1;I v105;v105=(I)((U)v63+v104);v63=v105;}

F v106;v106=g4;F v107;v107=0x1.4000000000000p4f;F v108;v108=rHigh(v106,v107);F v109;v109=0x1.d600000000000p9f;F v110;v110=rLow(v108,v109);g4=v110;
F v111;v111=g5;F v112;v112=0x1.4000000000000p4f;F v113;v113=rHigh(v111,v112);F v114;v114=0x1.0400000000000p9f;F v115;v115=rLow(v113,v114);g5=v115;
F v116;v116=g8;F v117;v117=v116;F v118;v118=0x1.ae00000000000p7f;F v119;v119=v45/v118;F v120;v120=0x1.0000000000000p-1f;F v121;v121=v119*v120;F v122;v122=v121-v117;F v123;v123=0x1.99999a0000000p-3f;F v124;v124=v122*v123;F v125;v125=v117+v124;g8=v125;
F v126;v126=0x1.4000000000000p5f;F v127;v127=0x1.c000000000000p3f;I v128;v128=g0;I v129;v129=10;F v130;v130=f16(v128,v129);F v131;v131=v127*v130;F v132;v132=v126+v131;g9=v132;
}
static F f16(I v0,I v1){
I v2;v2=remain(v0,v1);F v3;v3=(F)(v2);F v4;v4=(F)(v1);F v5;v5=v3/v4;F v6;v6=0x1.0000000000000p2f;F v7;v7=v5*v6;F v8;v8=0x1.0000000000000p1f;F v9;v9=v7-v8;F v10;v10=fabs(v9);F v11;v11=0x1.0000000000000p0f;F v12;v12=v10-v11;return v12;stop(4);}
static void f17(I v0){
F v1;F v2;v2=g4;I v3;v3=indexOf(v0,3);F v4;v4=a18[v3];F v5;v5=v2-v4;v1=v5;
F v6;F v7;v7=g5;I v8;v8=indexOf(v0,3);F v9;v9=a19[v8];F v10;v10=v7-v9;v6=v10;
F v11;F v12;v12=0x1.0000000000000p0f;F v13;v13=v1*v1;F v14;v14=v6*v6;F v15;v15=v13+v14;F v16;v16=sqrtf(v15);F v17;v17=rHigh(v12,v16);v11=v17;
F v18;F v19;F v20;v20=v1/v11;v18=v20;F v21;v21=v6/v11;v19=v21;v1=v18;v6=v19;
I v22;I v23;I v24;v24=0;v22=v24;I v25;v25=3;v23=v25;for(;;){
I v26;v26=v22>=v23;if(v26)break;
{F v27;I v28;v28=indexOf(v0,3);F v29;v29=a18[v28];F v30;v30=a18[v22];F v31;v31=v29-v30;v27=v31;
F v32;I v33;v33=indexOf(v0,3);F v34;v34=a19[v33];F v35;v35=a19[v22];F v36;v36=v34-v35;v32=v36;
F v37;F v38;v38=v27*v27;F v39;v39=v32*v32;F v40;v40=v38+v39;v37=v40;
I v41;v41=v22!=v0;I v42;if(v41){
F v43;v43=0x1.4000000000000p6f;F v44;v44=v43*v43;I v45;v45=v37<v44;v42=v45;}else{
I v46;v46=0;v42=v46;}
I v47;if(v42){
F v48;v48=0x1.47ae140000000p-7f;I v49;v49=v37>v48;v47=v49;}else{
I v50;v50=0;v47=v50;}
if(v47){

#if defined(__clang__) && __clang_major__ >= 14 && !defined(__FAST_MATH__) && defined(__aarch64__)
#pragma clang fp exceptions(maytrap)
#endif
F v51;v51=v27/v37;F v52;v52=0x1.e000000000000p4f;F v53;v53=v51*v52;F v54;v54=v1+v53;v1=v54;
F v55;v55=v32/v37;F v56;v56=0x1.e000000000000p4f;F v57;v57=v55*v56;F v58;v58=v6+v57;v6=v58;
}

}next7:;
I v59;v59=1;I v60;v60=(I)((U)v22+v59);v22=v60;}

F v61;F v62;v62=0x1.c000000000000p6f;F v63;v63=0x1.0000000000000p0f;F v64;v64=0x1.0000000000000p-2f;F v65;v65=(F)(v0);F v66;v66=v64*v65;F v67;v67=v63+v66;F v68;v68=v62*v67;v61=v68;
I v69;v69=indexOf(v0,3);I v70;v70=indexOf(v0,3);F v71;v71=a20[v70];F v72;v72=v71;F v73;v73=v1*v61;F v74;v74=v73-v72;F v75;v75=0x1.eb851e0000000p-6f;F v76;v76=v74*v75;F v77;v77=v72+v76;a20[v69]=v77;
I v78;v78=indexOf(v0,3);I v79;v79=indexOf(v0,3);F v80;v80=a21[v79];F v81;v81=v80;F v82;v82=v6*v61;F v83;v83=v82-v81;F v84;v84=0x1.eb851e0000000p-6f;F v85;v85=v83*v84;F v86;v86=v81+v85;a21[v78]=v86;
I v87;v87=indexOf(v0,3);F v88;v88=a18[v87];I v89;v89=indexOf(v0,3);F v90;v90=a20[v89];F v91;v91=0x1.1111120000000p-6f;F v92;v92=v90*v91;F v93;v93=v88+v92;a18[v87]=v93;
I v94;v94=indexOf(v0,3);F v95;v95=a19[v94];I v96;v96=indexOf(v0,3);F v97;v97=a21[v96];F v98;v98=0x1.1111120000000p-6f;F v99;v99=v97*v98;F v100;v100=v95+v99;a19[v94]=v100;
I v101;v101=indexOf(v0,3);F v102;v102=0x1.c000000000000p5f;F v103;v103=0x1.8000000000000p3f;I v104;v104=g0;I v105;v105=5;I v106;v106=mulI(v0,v105,290,51);I v107;v107=addI(v104,v106,290,47);I v108;v108=16;F v109;v109=f16(v107,v108);F v110;v110=v103*v109;F v111;v111=v102+v110;a22[v101]=v111;
I v112;v112=g16;I v113;v113=0;I v114;v114=v112==v113;I v115;if(v114){
I v116;v116=indexOf(v0,3);F v117;v117=a18[v116];F v118;v118=g4;F v119;v119=v117-v118;F v120;v120=v119*v119;I v121;v121=indexOf(v0,3);F v122;v122=a19[v121];F v123;v123=g5;F v124;v124=v122-v123;F v125;v125=v124*v124;F v126;v126=v120+v125;F v127;v127=0x1.8000000000000p4f;F v128;v128=v127*v127;I v129;v129=v126<v128;v115=v129;}else{
I v130;v130=0;v115=v130;}
if(v115){
I v131;v131=g12;I v132;v132=1;I v133;v133=subI(v131,v132,292,15);g12=v133;
I v134;v134=120;g16=v134;
I v135;v135=1;F v136;v136=g4;F v137;v137=g5;f5(v135,v136,v137,0x1.0000000000000p0f,0x0.0000000000000p-1022f,0x0.0000000000000p-1022f);
I v138;v138=g12;I v139;v139=0;I v140;v140=v138==v139;if(v140){
I v141;v141=2;g14=v141;
}

}

}
static void f18(I v0){
I v1;v1=0;I v2;v2=g16;I v3;v3=1;I v4;v4=subI(v2,v3,302,24);I v5;v5=high(v1,v4);g16=v5;
f15(v0);
I v6;I v7;I v8;v8=0;v6=v8;I v9;v9=3;v7=v9;for(;;){
I v10;v10=v6>=v7;if(v10)break;
{f17(v6);
}next8:;
I v11;v11=1;I v12;v12=(I)((U)v6+v11);v6=v12;}

I v13;I v14;I v15;v15=0;v13=v15;I v16;v16=3;v14=v16;for(;;){
I v17;v17=v13>=v14;if(v17)break;
{F v18;v18=a17[v13];F v19;v19=0x1.47ae160000000p-7f;F v20;v20=v18+v19;a17[v13]=v20;
F v21;v21=a15[v13];F v22;v22=g4;F v23;v23=v21-v22;F v24;v24=v23*v23;F v25;v25=a16[v13];F v26;v26=g5;F v27;v27=v25-v26;F v28;v28=v27*v27;F v29;v29=v24+v28;F v30;v30=0x1.e000000000000p4f;F v31;v31=v30*v30;I v32;v32=v29<v31;if(v32){
I v33;v33=g11;I v34;v34=1;I v35;v35=addI(v33,v34,310,20);g11=v35;
I v36;v36=0;F v37;v37=a15[v13];F v38;v38=a16[v13];f5(v36,v37,v38,0x1.0000000000000p0f,0x0.0000000000000p-1022f,0x0.0000000000000p-1022f);
f12(v13);
}

}next9:;
I v39;v39=1;I v40;v40=(I)((U)v13+v39);v13=v40;}

I v41;v41=g16;I v42;v42=0;I v43;v43=v41>v42;I v44;if(v43){
I v45;v45=g0;I v46;v46=10;I v47;v47=remain(v45,v46);I v48;v48=5;I v49;v49=v47<v48;v44=v49;}else{
I v50;v50=0;v44=v50;}
F v51;if(v44){
F v52;v52=0x1.cccccc0000000p-2f;v51=v52;}else{
F v53;v53=0x1.0000000000000p0f;v51=v53;}
g10=v51;
I v54;v54=45;I v55;v55=g0;I v56;v56=60;I v57;v57=divide(v55,v56);I v58;v58=subI(v54,v57,316,25);g13=v58;
I v59;v59=g14;I v60;v60=0;I v61;v61=v59==v60;I v62;if(v61){
I v63;v63=g11;I v64;v64=12;I v65;v65=v63>=v64;v62=v65;}else{
I v66;v66=0;v62=v66;}
if(v62){
I v67;v67=1;g14=v67;
}

I v68;v68=g14;I v69;v69=0;I v70;v70=v68==v69;I v71;if(v70){
I v72;v72=g13;I v73;v73=0;I v74;v74=v72<=v73;v71=v74;}else{
I v75;v75=0;v71=v75;}
if(v71){
I v76;v76=2;g14=v76;
}

}
size_t vy_columns(void){return 23;}
void *vy_column(int32_t id){switch(id){
case 0:return a0;
case 1:return a1;
case 2:return a2;
case 3:return a3;
case 4:return a4;
case 5:return a5;
case 6:return a6;
case 7:return a7;
case 8:return a8;
case 9:return a9;
case 10:return a10;
case 11:return a11;
case 12:return a12;
case 13:return a13;
case 14:return a14;
case 15:return a15;
case 16:return a16;
case 17:return a17;
case 18:return a18;
case 19:return a19;
case 20:return a20;
case 21:return a21;
case 22:return a22;
default:return NULL;}}
size_t vy_globals(void){return 17;}
void *vy_global(int32_t id){switch(id){
case 0:return &g0;
case 1:return &g1;
case 2:return &g2;
case 3:return &g3;
case 4:return &g4;
case 5:return &g5;
case 6:return &g6;
case 7:return &g7;
case 8:return &g8;
case 9:return &g9;
case 10:return &g10;
case 11:return &g11;
case 12:return &g12;
case 13:return &g13;
case 14:return &g14;
case 15:return &g15;
case 16:return &g16;
default:return NULL;}}
void vx_playReset(void){f6();}
void vx_playStep(I v0){f7(v0);}

void restart(void){
g0=0;
g1=0;
g2=0;
g3=42;
g4=0;
g5=0;
g6=0;
g7=0;
g8=0;
g9=48;
g10=1;
g11=0;
g12=3;
g13=0;
g14=0;
g15=0;
g16=0;
memset(vy_column(0),0,512);
memset(vy_column(1),0,512);
memset(vy_column(2),0,512);
memset(vy_column(3),0,512);
memset(vy_column(4),0,512);
memset(vy_column(5),0,512);
memset(vy_column(6),0,512);
memset(vy_column(7),0,512);
memset(vy_column(8),0,512);
memset(vy_column(9),0,512);
memset(vy_column(10),0,512);
memset(vy_column(11),0,512);
memset(vy_column(12),0,512);
memset(vy_column(13),0,512);
memset(vy_column(14),0,512);
memset(vy_column(15),0,12);
memset(vy_column(16),0,12);
memset(vy_column(17),0,12);
memset(vy_column(18),0,12);
memset(vy_column(19),0,12);
memset(vy_column(20),0,12);
memset(vy_column(21),0,12);
memset(vy_column(22),0,12);
vx_playReset();}
void step(int32_t input){vx_playStep(input);}
const void *observe(void){
static uint32_t outputWords[1961];
memcpy(outputWords+0,vy_global(0),4);
memcpy(outputWords+1,vy_global(1),4);
memcpy(outputWords+2,vy_global(2),4);
memcpy(outputWords+3,vy_global(3),4);
memcpy(outputWords+4,vy_global(4),4);
memcpy(outputWords+5,vy_global(5),4);
memcpy(outputWords+6,vy_global(6),4);
memcpy(outputWords+7,vy_global(7),4);
memcpy(outputWords+8,vy_global(8),4);
memcpy(outputWords+9,vy_global(9),4);
memcpy(outputWords+10,vy_global(10),4);
memcpy(outputWords+11,vy_global(11),4);
memcpy(outputWords+12,vy_global(12),4);
memcpy(outputWords+13,vy_global(13),4);
memcpy(outputWords+14,vy_global(14),4);
memcpy(outputWords+15,vy_global(15),4);
memcpy(outputWords+16,vy_global(16),4);
memcpy(outputWords+17,vy_column(0),512);
memcpy(outputWords+145,vy_column(1),512);
memcpy(outputWords+273,vy_column(2),512);
memcpy(outputWords+401,vy_column(3),512);
memcpy(outputWords+529,vy_column(4),512);
memcpy(outputWords+657,vy_column(5),512);
memcpy(outputWords+785,vy_column(6),512);
memcpy(outputWords+913,vy_column(7),512);
memcpy(outputWords+1041,vy_column(8),512);
memcpy(outputWords+1169,vy_column(9),512);
memcpy(outputWords+1297,vy_column(10),512);
memcpy(outputWords+1425,vy_column(11),512);
memcpy(outputWords+1553,vy_column(12),512);
memcpy(outputWords+1681,vy_column(13),512);
memcpy(outputWords+1809,vy_column(14),512);
memcpy(outputWords+1937,vy_column(15),12);
memcpy(outputWords+1940,vy_column(16),12);
memcpy(outputWords+1943,vy_column(17),12);
memcpy(outputWords+1946,vy_column(18),12);
memcpy(outputWords+1949,vy_column(19),12);
memcpy(outputWords+1952,vy_column(20),12);
memcpy(outputWords+1955,vy_column(21),12);
memcpy(outputWords+1958,vy_column(22),12);
return outputWords;}
