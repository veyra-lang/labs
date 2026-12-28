// Godot sees a compact frame. Its coordinates and observation values
// travel in one call per drawn frame, regardless of the tick rate.
import { methods } from './methods.mjs'

const prelude = `#include "board.h"
typedef vg_game Instance;
static Instance *new_instance(void) { return vg_create(); }
static void release(Instance *state) { vg_free(state); }

static void frame(Instance *self,void *ret) {
    const vg_frame *f=vg_read(self);
    if(!f) { series(ret,0); return; }
    int64_t n=9+f->valueCount+5*f->nodeCount+16*f->shapeCount+10*f->eventCount;
    double *p=series(ret,n);
    if (!p) return;
    *p++=f->tick;
    *p++=f->result;
    *p++=f->width;
    *p++=f->height;
    *p++=f->hz;
    *p++=f->valueCount;
    *p++=f->nodeCount;
    *p++=f->shapeCount;
    *p++=f->eventCount;
    for(int i=0;i<f->valueCount;i++) *p++=f->values[i];
    for(int i=0;i<f->nodeCount;i++){
        const vg_node *node=&f->nodes[i];
        *p++=node->x;
        *p++=node->y;
        *p++=node->z;
        *p++=node->enabled;
        *p++=node->active;
    }
    for(int i=0;i<f->shapeCount;i++){
        const vg_shape *s=&f->shapes[i];
        *p++=s->layer;
        *p++=s->row;
        *p++=s->color;
        *p++=s->x;
        *p++=s->y;
        *p++=s->x2;
        *p++=s->y2;
        *p++=s->width;
        *p++=s->height;
        *p++=s->radius;
        *p++=s->angle;
        *p++=s->alpha;
        *p++=s->value;
        *p++=s->strokeWidth;
        *p++=s->glow;
        *p++=s->shadow;
    }
    for(int i=0;i<f->eventCount;i++){
        const vg_event *e=&f->events[i];
        *p++=e->kind;
        *p++=e->tick;
        *p++=e->serial;
        *p++=e->seed;
        *p++=e->x;
        *p++=e->y;
        *p++=e->dx;
        *p++=e->dy;
        *p++=e->value;
        *p++=e->age;
    }
}
`

export function gameBindings(className = 'VeyraGame') {
  const commands = [
    ['restart', 'vg_reset(self)'],
    ['outcome', 'vg_status(self)'],
    ['verify_recording', 'vg_verify(vg_read(self))'],
    ['recorded_ticks', 'vg_recorded_count()'],
    ['state_bytes', 'vg_simulation_bytes()+vg_board_bytes()'],
    [
      'recorded_command',
      'integer(args[0])>=0 && integer(args[0])<vg_recorded_count() ? vg_recorded_command((uint32_t)integer(args[0])) : 0',
      [['tick', 'int']],
    ],
    [
      'step',
      'fits32(integer(args[0])) ? vg_step(self,(int32_t)integer(args[0])) : 4',
      [['command', 'int']],
    ],
    [
      'command',
      'vg_command((uint32_t)integer(args[0]),boolean(args[1]),boolean(args[2]),number(args[3]),number(args[4]))',
      [
        ['actions', 'int'],
        ['pointer', 'bool'],
        ['down', 'bool'],
        ['u', 'double'],
        ['v', 'double'],
      ],
    ],
  ].map(([name, value, args = []]) => ({
    name,
    result: 'int',
    params: args.map(([name, type]) => ({ name, type })),
    body: '*(int64_t*)ret=' + value + ';',
  }))
  return methods(className, prelude, [
    ...commands,
    { name: 'frame', result: 'series', params: [], body: 'frame(self,ret);' },
    {
      name: 'advance',
      result: 'int',
      params: [{ name: 'commands', type: 'series' }],
      body: `int64_t count=length(args[0]);
*(int64_t*)ret=4;
if(count<0 || count>8192)break;
const double *input=count?const_data(args[0],0):NULL;
if(count && !input)break;
int valid=1;
for(int64_t i=0;i<count;i++){
    double v=input[i];
    if(!(v>=INT32_MIN && v<=INT32_MAX && trunc(v)==v)){valid=0;break;}
}
if(!valid)break;
int status=0;
for(int64_t i=0;i<count && !status;i++)status=vg_step(self,(int32_t)input[i]);
*(int64_t*)ret=status;`,
    },
  ])
}
