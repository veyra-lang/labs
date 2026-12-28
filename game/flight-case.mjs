// The laboratory runs this flight in fresh copies of the original and applied
// modules. Never call reset on the ship the player is steering.
import { instantiate } from '../src/index.mjs'

export function flightTrial(bytes) {
  const instance = instantiate(bytes)
  function step(name, ...args) {
    instance.exports.$fuel.value = 24000
    instance.call(name, ...args)
  }
  step('reset')
  step('course', 101)
  for (let i = 0; i < 240; i++) step('fly', 0.1, -0.06, false, true)
  const distance = instance.exports.distance.value
  if (!Number.isFinite(distance)) throw RangeError('Invalid flight distance')
  return distance
}

export const flightCaseRu = {
  category: 'Воздушная гонка',
  design:
    'Человек, учитель и обученная сеть управляют одним и тем же кораблём. Veyra пересчитывает полёт 120 раз в секунду и проверяет, где каждый корабль пересёк плоскость кольца. Пройди с напарником два кольца из трёх, чтобы открыть золотой маршрут. Он сокращает оставшийся путь на 90 метров.',
  experiment:
    'На вкладке «Полёт» выбери «Комету» и нажми «Применить». Вернись сюда и сравни пройденный путь. Затем открой вкладку пилота, обучи напарника и начни гонку в паре. Когда появится золотое кольцо, пройди через него. Отмотай полёт назад и теперь выбери обычное кольцо.',
  trial: [
    'Как далеко улетел корабль?',
    'На трассе 101 задаём одинаковое управление в течение 240 шагов. Пройденное расстояние — {n} м.',
  ],
  alternative:
    'Автопилот в меню следует готовой линии. Учитель учитывает положение кольца и скорость корабля. Нейросеть учится по примерам учителя. Её 97 параметров можно сохранить в файле на 244 байта и использовать в следующей гонке.',
  limit:
    'Трассы для обучения и проверки создаёт один генератор. В паре корабли летят с одинаковой продольной скоростью. У каждого своё управление по высоте и по горизонтали. За море, камеру и модели отвечает Three.js.',
}
export const flightCaseEn = {
  design:
    'You, the teacher and the trained network steer the same ship. Veyra advances it 120 times a second and checks where each ship crossed the gate plane. Hit two of three gates together to unlock a golden shortcut. Each shortcut saves 90 metres.',
  experiment:
    'Open the flight settings, choose Comet, press Apply and return here to compare the distance. Then open the pilot tab and train a wingman for the paired race. Fly through a gold gate. Rewind and choose the regular gate instead.',
  trial: [
    'How far did the ship fly?',
    'Fly course 101 for 240 ticks with identical controls. The ship travels {n} metres.',
  ],
  alternative:
    'The menu autopilot follows a preset curve. The teacher responds to the location of the gate and the velocity of the ship. A network learns from the teacher’s examples. Its 97 parameters fit in a 244-byte file for another race.',
  limit:
    'Training and evaluation share a course generator. Both ships travel at the same forward speed but steer independently in two directions. Three.js draws the sea, the view and the ships.',
}
