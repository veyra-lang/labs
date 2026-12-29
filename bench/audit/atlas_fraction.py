"""Extra finite double inputs distinct from the original byte-grid protocol."""
import math
from random import Random

from atlas_inputs import WIDTH


def fractional_pairs(seed):
    rng = Random(seed ^ 0x9412DE81)

    def series():
        return [rng.random() for _ in range(WIDTH)]

    def runs():
        data = []
        while len(data) < WIDTH:
            value = (1 + rng.getrandbits(52)) / (2**52 + 1)
            data.extend([value] * rng.randrange(3, 104))
        return data[:WIDTH]

    def edge():
        samples = [0.0, math.nextafter(0.0, 1.0), math.nextafter(1.0, 0.0)]
        for x in (2/9, 0.5, 7/9, 0.025):
            samples.extend([math.nextafter(x, 0.0), x, math.nextafter(x, 1.0)])
        return [rng.choice(samples) for _ in range(WIDTH)]

    def curve(stride):
        return [(((i*stride) % WIDTH) + 1) / (WIDTH + 3) for i in range(WIDTH)]

    yield "fractional", series(), series()
    yield "nonzero-runs", runs(), runs()
    yield "activation-edges", edge(), edge()
    yield "curves", curve(1), curve(3)
