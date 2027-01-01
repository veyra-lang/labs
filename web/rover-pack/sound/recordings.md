# Rover Rally engine recordings

Each source below was published on Freesound by its author under
[CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/).
The in-game engines are fictional combinations of these recordings.
None represents an exact recording of a particular production model.
The sounds contain no soundtrack or music.

| Recording | Contributor | Freesound ID |
| --- | --- | --- |
| [Car Startup (Engine Ignition)](https://freesound.org/people/magnuswaker/sounds/581082/) | magnuswaker | 581082 |
| [v8 engine rev.wav](https://freesound.org/people/overmedium/sounds/651534/) | overmedium | 651534 |
| [S63 AMG V8 Engine Revs](https://freesound.org/people/marcelweiss/sounds/505321/) | marcelweiss | 505321 |
| [Ignition Starting and Engine Rev on a Vintage Race Car](https://freesound.org/people/timothyd4y/sounds/472610/) | timothyd4y | 472610 |
| [Open header V8 cars idling and revving](https://freesound.org/people/holderall/sounds/432508/) | holderall | 432508 |
| [Lambo idle and rev.mp3](https://freesound.org/people/cheesepuff/sounds/112075/) | cheesepuff | 112075 |
| [Car Go Fast!](https://freesound.org/people/Beetlemuse/sounds/678961/) | Beetlemuse | 678961 |
| [Big Block V8 Rev.mp3](https://freesound.org/people/Henaway/sounds/127980/) | Henaway | 127980 |
| [Chevrolet Caprice (motor at different speeds & driving away)](https://freesound.org/people/romanholtwick/sounds/391671/) | romanholtwick | 391671 |
| [lambo rev.mp3](https://freesound.org/people/cheesepuff/sounds/112076/) | cheesepuff | 112076 |
| [Car Engine](https://freesound.org/people/Kraftaggregat/sounds/737642/) | Kraftaggregat | 737642 |
| [3008-start-idle-rev-shutoff.wav](https://freesound.org/people/Mihacappy/sounds/815853/) | Mihacappy | 815853 |
| [4WD Engine & Rev.wav](https://freesound.org/people/Alex_hears_things/sounds/379914/) | Alex_hears_things | 379914 |
| [Car Engine Contact Recording-Mini Cooper S 2019.wav](https://freesound.org/people/TheLittleCrow/sounds/669618/) | TheLittleCrow | 669618 |

## Processing

The six `ignition-*.mp3` assets combine trimmed starts, throttle and
idle sections. They use different pitch, equalization, fades and loop points.
They are mono, 24 kHz, 96 kbit/s. After the first throttle lift they loop
between 3.20 and 7.36 seconds with extra matching samples at the end.

`exhaust.wav` is a 16 kHz mono PCM bank. In order it holds a low and a high
load texture for petrol, diesel, V6, V8, V10 and V12. Each texture uses
4,096 samples. Band-limited pressure data is blended with the smoothed
measured spectrum and crossfaded across the loop. The real-time and offline
mixers share the playback code in `exhaust.mjs`. They apply engine speed,
load, throttle lift, shifts, distance and the environment during playback.
