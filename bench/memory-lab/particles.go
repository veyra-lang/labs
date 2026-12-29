package main

import (
	"bufio"
	"fmt"
	"os"
	"runtime"
)

const limit = 1048600

var pool []int32
var used, requests, retired, bytes int

func acquire(n int) {
	if n <= len(pool) {
		return
	}
	next := min(limit, max(8, n, len(pool)*2))
	larger := make([]int32, next)
	copy(larger, pool[:used])
	if len(pool) > 0 {
		retired++
	}
	pool = larger
	requests++
	bytes += next * 4
}
func emit(amount, first, life int32) bool {
	if amount < 0 || int(amount) > (limit-used)/8 || life < 1 {
		return false
	}
	acquire(used + int(amount)*8)
	for i := int32(0); i < amount; i++ {
		id := first + i
		pool[used] = id
		pool[used+1] = (id*197 + 31) & 65535
		pool[used+2] = (id*113 + 8191) & 65535
		pool[used+3] = ((id * 43) & 1023) - 512
		pool[used+4] = ((id * 61) & 1023) - 512
		pool[used+5] = life
		pool[used+6] = (id*17 + 97) & 4095
		pool[used+7] = (id*131 + 171) & 65535
		used += 8
	}
	return true
}
func advance(wind, gravity, tick int32) {
	write := 0
	for k := 0; k < used; k += 8 {
		ttl := pool[k+5] - 1
		if ttl <= 0 {
			continue
		}
		id := pool[k]
		vx := pool[k+3] + wind + ((id + tick) & 3) - 1
		vy := pool[k+4] - gravity
		x := (pool[k+1] + vx) & 65535
		y := pool[k+2] + vy
		if y < 0 {
			y = -y
			vy = (-vy * 3) / 4
		}
		if y > 65535 {
			y = 131070 - y
			vy = -(vy * 3 / 4)
		}
		energy := (pool[k+6] + (x & 63) + (y & 31)) & 4095
		colour := (pool[k+7] + energy + tick) & 65535
		pool[write] = id
		pool[write+1] = x
		pool[write+2] = y
		pool[write+3] = vx
		pool[write+4] = vy
		pool[write+5] = ttl
		pool[write+6] = energy
		pool[write+7] = colour
		write += 8
	}
	used = write
}
func fingerprint() int32 {
	h := int32(16568)
	for _, v := range pool[:used] {
		h = ((h * 33) ^ v) & 2147483647
	}
	return h
}
func main() {
	fixed := os.Args[1] == "fixed"
	input := bufio.NewReader(os.Stdin)
	var before, after runtime.MemStats
	var op, a, b, c int32
	for {
		if _, err := fmt.Fscan(input, &op, &a, &b, &c); err != nil {
			return
		}
		requests, retired, bytes = 0, 0, 0
		ok := 1
		runtime.ReadMemStats(&before)
		switch op {
		case 0:
		case 1:
			if fixed {
				acquire(limit)
			}
		case 2:
			if !emit(a, b, c) {
				ok = 0
			}
		case 3:
			advance(a, b, c)
		case 4:
			used = 0
		case 5, 7:
			used = 0
			if fixed && op == 5 {
				clear(pool)
			} else {
				if len(pool) > 0 {
					retired++
				}
				pool = nil
			}
		case 6:
			runtime.GC()
		default:
			panic("bad operation")
		}
		sum := fingerprint()
		runtime.ReadMemStats(&after)
		fmt.Println(ok, used/8, cap(pool), sum, requests, 0, retired, bytes, -1, after.HeapAlloc, after.HeapSys, after.TotalAlloc-before.TotalAlloc, after.Mallocs-before.Mallocs)
	}
}
