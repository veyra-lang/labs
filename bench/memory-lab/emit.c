// Retrieve exactly the same library translation unit as the native driver
// through the compiler's own ABI. Save its header for a byte comparison.
#include "abi.h"
#include <stdio.h>
#include <stdlib.h>

int main(int argc, char **argv) {
    if (argc != 3 || vx_configure(2,0,0) || vx_tracing(0)) return 2;
    size_t count = fread(vx_source(),1,(size_t)vx_inputCapacity(),stdin);
    if (ferror(stdin) || fgetc(stdin) != EOF) return 3;
    int32_t written = vx_compile((int32_t)count,LIBRARY,4194400);
    int32_t cut = vx_headerOffset();
    if (cut <= 0 || cut >= written || written > vx_outputCapacity()) return 4;
    for (int i=0;i<2;i++) {
        FILE *file = fopen(argv[i+1],"wb");
        size_t bytes = (size_t)(i ? written-cut : cut);
        if (!file || fwrite(vx_output()+(i ? cut : 0),1,bytes,file)!=bytes || fclose(file)) return 5;
    }
    return 0;
}
