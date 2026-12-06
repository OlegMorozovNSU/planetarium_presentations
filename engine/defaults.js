/* CONFIG по умолчанию для всех презентаций. Значения, зависящие от площадки
   (tiltDeg, resolution), сверять с context/venue.md. Дека может перекрыть любое поле в deck.config. */
export const CONFIG = {
  tiltDeg: 40,          // угол центра текстового экрана от зенита в сторону «фронта» (низ кадра). 10…75
  screenFovDeg: 76,     // угловая ширина текстового экрана (высота = ширина × 9/16)
  resolution: 2048,     // стартовое разрешение купола: 1024 | 2048 | 4096
  defaultTheme: 'nightBlack',   // тема всех слайдов, кроме обложек: чёрное небо
  coverTheme: 'night',          // тема обложек (cover): синее небо с полосой Млечного Пути
  fadeSec: 0.8,         // длительность перехода между слайдами
  autoplaySec: 0,       // 0 = вручную; иначе автопереход каждые N секунд (по кругу)
  starScale: 1,         // множитель плотности звёзд 0.5…2
  skySpeed: 0.0105,     // стандарт: одна скорость вращения неба на всех слайдах (рад/с); slide.speed перекрывает
  logo: 'style/assets/logo-sunc-nsu.png',   // обязательный логотип СУНЦ НГУ на обложках (раскладка cover); путь от корня проекта
  // общие модели небесных тел для всех анимаций (sunModel, earthModel в движке); пути от корня проекта
  models: {
    sun: 'style/assets/models/sun-map.jpg',   // карта фотосферы 2:1, построена по снимку NASA/SDO/HMI (CC BY 4.0) — см. models/README.md
    earth: 'style/assets/models/earth.jpg',   // карта Земли 2:1, NASA Earth Observatory (общественное достояние)
    // планеты — Solar System Scope (CC BY 4.0), см. models/README.md
    mercury: 'style/assets/models/mercury.jpg', venus: 'style/assets/models/venus.jpg', mars: 'style/assets/models/mars.jpg',
    jupiter: 'style/assets/models/jupiter.jpg', saturn: 'style/assets/models/saturn.jpg', saturnRing: 'style/assets/models/saturn-ring.png',
    uranus: 'style/assets/models/uranus.jpg', neptune: 'style/assets/models/neptune.jpg',
    milkyWay: 'style/assets/models/milky-way.jpg',   // Млечный Путь сверху, NASA/JPL-Caltech/R. Hurt (PIA10748), общественное достояние
  },
};
