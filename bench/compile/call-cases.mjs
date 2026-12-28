// Shared host contract for a normal process and the cross-target probes.
// All calls use generated public functions, including after a longjmp.
export const calls = `state writes=0
buffer samples:int[4]
mask selected[65]
pub fn cost(gain:int, armour:int)->int=max(0,gain-armour)
pub fn change(x:int){writes+=x}
pub fn cheap(on:bool,x:int)->int{
    if on { return clamp(x,-8,8) }
    return -x
}
pub fn outer(a:int,b:int)->int = cost(a,b)
pub fn divide(a:int,b:int)->int=a/b
pub fn modulo(a:int,b:int)->int=a%b
pub fn read(i:int)->int=samples[i]
pub fn selectedCount()->int=count(selected)
pub fn loop(n:int)->int {
    var total=0
    for i in 0..n { total+=i }
    return total
}
pub fn tree(n:int)->int {
    if n<=0 { return 1 }
    return tree(n-1)+tree(n-1)
}
pub fn descend(n:int)->int {
    if n<=0 { return n }
    return 1+descend(n-1)
}
pub fn even(n:int)->bool {
    if n==0 { return true }
    return odd(n-1)
}
fn odd(n:int)->bool {
    if n==0 { return false }
    return even(n-1)
}
pub fn indirect(n:int)->int=left(n)
fn left(n:int)->int = if n>0 { 1+middle(n-1) } else { n }
fn middle(n:int)->int=right(n)
fn right(n:int)->int=left(n)
pub fn descendVoid(n:int) {
    if n<=0 { return }
    writes+=1
    descendVoid(n-1)
}
pub fn checked(n:int)->int {
    if n<=0 { assert false }
    return checked(n-1)
}
pub fn heavy(n:int)->int {
    var value=n
    ${Array.from({ length: 64 }, (_, i) => 'let v' + i + ' = n + ' + i + ' value+=v' + i).join('\n    ')}
    if n<=0 { return value }
    return heavy(n-1)
}
`

export const budget = 3000000
export function host(balance = budget) {
  const line = name => calls.slice(0, calls.indexOf('fn ' + name + '(')).split('\n').length
  return `
#define CHECK(condition) do { if(!(condition)){ \\
 fprintf(stderr,"Check failed at line %d: %s\\n",__LINE__,#condition);return 1; } ++checks; \\
} while(0)
int main(void) {
    int checks=0;
    vy_state *s=vy_new();
    CHECK(s!=NULL);
    int32_t *fuel=vy_global(s,"$fuel"),*writes=vy_global(s,"writes");
    CHECK(fuel && writes);
    int32_t answer=-77;
    CHECK(vy_call_cost(NULL,1,1,&answer)==4);
    CHECK(vy_call_cost(s,1,1,NULL)==4);
    *fuel=0;
    CHECK(vy_call_cost(s,9,4,&answer)==0 && answer==5 && *fuel==${balance - 1});
    CHECK(vy_call_cost(s,1,7,&answer)==0 && answer==0 && *fuel==${balance - 1});
    CHECK(vy_call_cost(s,INT32_MIN,1,&answer)==0 && answer==INT32_MAX && *fuel==${balance - 1});
    CHECK(vy_call_cheap(s,-8,23,&answer)==0 && answer==8 && *fuel==${balance - 1});
    CHECK(vy_call_change(s,5)==0 && *writes==5 && *fuel==${balance - 1});
    CHECK(vy_call_divide(s,42,0,&answer)==2 && *fuel==${balance - 1});
    CHECK(vy_call_divide(s,INT32_MIN,-1,&answer)==2);
    CHECK(vy_call_modulo(s,42,0,&answer)==2);
    CHECK(vy_call_read(s,-1,&answer)==1);
    CHECK(vy_call_read(s,4,&answer)==1);
    CHECK(vy_call_read(s,0,&answer)==0 && answer==0);
    answer=-77;
    ${
      balance === 1
        ? `
    CHECK(vy_call_outer(s,9,4,&answer)==3 && answer==-77 && *fuel==0);
    CHECK(vy_call_descend(s,1,&answer)==3 && answer==-77 && *fuel==0);
    CHECK(vy_call_selectedCount(s,&answer)==3 && answer==-77 && *fuel==0);
    CHECK(vy_call_loop(s,1,&answer)==3 && answer==-77 && *fuel==0);
    CHECK(vy_call_indirect(s,0,&answer)==3 && answer==-77 && *fuel==0);
    CHECK(vy_call_cost(s,9,4,&answer)==0 && answer==5 && *fuel==0);
    `
        : `
    CHECK(vy_call_selectedCount(s,&answer)==0 && answer==0 && *fuel==${balance - 4});
    CHECK(vy_call_loop(s,${balance},&answer)==3 && *fuel==0);
    CHECK(vy_call_outer(s,9,4,&answer)==0 && answer==5 && *fuel==${balance - 2});
    CHECK(vy_call_loop(s,4,&answer)==0 && answer==6 && *fuel==${balance - 5});
    CHECK(vy_call_descend(s,255,&answer)==0 && answer==255 && *fuel==${balance - 256});
    answer=-77;
    CHECK(vy_call_descend(s,256,&answer)==9 && answer==-77 && *fuel==${balance - 257});
    CHECK(vy_error_line(s)==${line('descend')} && vy_error_column(s)==8);
    CHECK(vy_call_descend(s,11,&answer)==0 && answer==11 && *fuel==${balance - 12});
    CHECK(vy_error_line(s)==0 && vy_error_column(s)==0);
    CHECK(vy_call_even(s,254,&answer)==0 && answer==1);
    CHECK(vy_call_even(s,255,&answer)==0 && answer==0);
    CHECK(vy_call_even(s,256,&answer)==9 && vy_error_line(s)==${line('even')});
    CHECK(vy_call_indirect(s,10,&answer)==0 && answer==10 && *fuel==${balance - 32});
    CHECK(vy_call_indirect(s,200,&answer)==9 && vy_error_line(s)==${line('middle')});
    CHECK(vy_call_checked(s,3,&answer)==5);
    CHECK(vy_call_descendVoid(s,256)==9 && *writes==261);
    CHECK(vy_error_line(s)==${line('descendVoid')});
    for(int i=0;i<1000;i++) {
      CHECK(vy_call_descendVoid(s,3)==0 && *fuel==${balance - 4});
      CHECK(vy_call_even(s,6,&answer)==0 && answer==1 && *fuel==${balance - 7});
    }
    CHECK(*writes==3261);
    CHECK(vy_call_tree(s,10,&answer)==0 && answer==1024 && *fuel==${balance - 2047});
    CHECK(vy_call_heavy(s,0,&answer)==0 && answer==2016);
    CHECK(vy_call_heavy(s,100,&answer)==9);
    CHECK(vy_error_line(s)==${line('heavy')});
    CHECK(vy_call_cost(s,6,2,&answer)==0 && answer==4);
    CHECK(vy_error_line(s)==0 && vy_error_column(s)==0);
    `
    }
    vy_reset(s);
    CHECK(*writes==0 && *fuel==${balance});
    vy_free(s);
    printf("%d native call checks passed\\n",checks);
    return 0;
}
`
}
