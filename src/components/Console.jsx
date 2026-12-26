// Isometric drawing of the puzzle console. All elements are decorative.
const screws = [
  [13, 12],
  [355, 12],
  [13, 180],
  [355, 180],
  [127, 12],
  [241, 180],
];
const cables = ["#f6ad29", "#f54e36", "#4ba2df", "#dce7eb", "#fbb523"];
const digits = [
  "abcdef",
  "bc",
  "abdeg",
  "abcdg",
  "bcfg",
  "acdfg",
  "acdefg",
  "abc",
  "abcdefg",
  "abcdfg",
];
const segments = {
  a: "M3 1h10",
  b: "M15 3v9",
  c: "M15 16v10",
  d: "M3 28h10",
  e: "M1 16v10",
  f: "M1 3v9",
  g: "M3 14.5h10",
};
export function ConsoleArt({ minutes = 15 }) {
  const nums =
    minutes < 100
      ? String(minutes).padStart(2, "0") + "00"
      : String(Math.floor(minutes / 60)).padStart(2, "0") +
        String(minutes % 60).padStart(2, "0");
  return (
    <svg className="console" viewBox="0 0 540 286" aria-hidden="true">
      <defs>
        <linearGradient id="steel" x2=".35" y2="1">
          <stop stopColor="#6c6a63" />
          <stop offset=".1" stopColor="#48494b" />
          <stop offset=".6" stopColor="#27282b" />
          <stop offset="1" stopColor="#454647" />
        </linearGradient>
        <linearGradient id="face" x2=".8" y2=".8">
          <stop stopColor="#36383c" />
          <stop offset="1" stopColor="#151719" />
        </linearGradient>
        <linearGradient id="lip">
          <stop stopColor="#373739" />
          <stop offset=".13" stopColor="#141516" />
          <stop offset=".83" stopColor="#26282a" />
          <stop offset="1" stopColor="#151515" />
        </linearGradient>
        <pattern
          id="warning"
          width="15"
          height="15"
          patternTransform="skewX(-30)"
          patternUnits="userSpaceOnUse"
        >
          <rect width="8" height="15" fill="#fbb32e" />
        </pattern>
        <pattern id="vents" width="7" height="10" patternUnits="userSpaceOnUse">
          <rect width="3.5" height="10" fill="#08090b" />
        </pattern>
        <filter id="glow" x="-50%" y="-50%" width="200%" height="200%">
          <feGaussianBlur stdDeviation="4" />
        </filter>
        <g id="bolt">
          <circle r="4.3" fill="#121417" stroke="#767677" />
          <circle r="2.5" fill="#74716c" />
          <path d="M-1.7 1.7 1.7-1.7" stroke="#191a1c" />
        </g>
        <g id="case">
          <path d="M2 16 15 2H353L366 16V174L353 190H15L2 176Z" />
        </g>
      </defs>
      <g transform="translate(146 9)">
        <g transform="matrix(.995 .269 -.665 .686 0 0)">
          {Array.from({ length: 49 }, (_, i) => (
            <use
              key={i}
              href="#case"
              transform={
                "translate(" + (48 - i) * 0.78 + " " + (48 - i) * 1.16 + ")"
              }
              fill={
                i < 3
                  ? "#0e0e0d"
                  : i === 4 || i === 31
                    ? "#59534a"
                    : i === 28 || i === 29
                      ? "#090909"
                      : "url(#lip)"
              }
            />
          ))}
        </g>
        <g transform="matrix(.995 .269 0 1 -110 135)">
          <rect
            x="35"
            y="11"
            width="68"
            height="16"
            rx="2"
            fill="#131415"
            stroke="#524b3e"
          />
          <rect x="39" y="14" width="60" height="10" fill="url(#warning)" />
          <rect x="233" y="12" width="66" height="11" fill="url(#vents)" />
          {[14, 113, 200, 310].map((x) => (
            <g key={x} transform={"translate(" + x + " 1)"}>
              <path d="M0 0h20v33H0z" fill="#111" stroke="#68665e" />
              <rect x="3" y="6" width="14" height="22" fill="url(#steel)" />
              <path d="M3 8H17" stroke="#c3baa8" />
            </g>
          ))}
          <path
            d="M138 17v22h54V17"
            stroke="#090a0b"
            strokeWidth="10"
            fill="none"
          />
          <path
            d="M138 17v19h54V17"
            stroke="#59595a"
            strokeWidth="2"
            fill="none"
          />
        </g>
        <g transform="matrix(.665 -.686 0 1 -118 122)">
          {[18, 50, 82, 114].map((x) => (
            <rect
              key={x}
              x={x}
              y="16"
              width="24"
              height="12"
              fill="url(#vents)"
            />
          ))}
        </g>
        <g transform="matrix(.995 .269 -.665 .686 0 0)">
          <use
            href="#case"
            fill="url(#steel)"
            stroke="#b2996d"
            strokeWidth="2"
          />
          <path
            d="M9 20 20 8H348L359 20V172L348 183H20L9 172Z"
            fill="#111316"
            stroke="#141415"
            strokeWidth="3"
          />
          <path
            d="M14 23 25 12H343L354 23V169L343 179H25L14 169Z"
            fill="url(#face)"
            stroke="#79776e"
          />
          {screws.map(([x, y]) => (
            <use key={x + "-" + y} href="#bolt" x={x} y={y} />
          ))}
          <rect
            x="23"
            y="23"
            width="97"
            height="145"
            rx="5"
            fill="#131314"
            stroke="#696760"
            strokeWidth="2"
          />
          {cables.map((c, i) => (
            <g key={c + i} transform={"translate(25 " + (42 + i * 26) + ")"}>
              <rect
                x="0"
                y="-6"
                width="14"
                height="12"
                fill="url(#steel)"
                stroke="#060706"
              />
              <rect
                x="80"
                y="-6"
                width="14"
                height="12"
                fill="url(#steel)"
                stroke="#060706"
              />
              <path
                d={
                  "M9 0 C38 " +
                  (-25 + i * 8) +
                  " 57 " +
                  (i % 2 ? 24 : -17) +
                  " 85 0"
                }
                fill="none"
                stroke="#030404"
                strokeWidth="9"
                transform="translate(0 3)"
              />
              <path
                d={
                  "M9 0 C38 " +
                  (-25 + i * 8) +
                  " 57 " +
                  (i % 2 ? 24 : -17) +
                  " 85 0"
                }
                fill="none"
                stroke={c}
                strokeWidth="5"
                strokeLinecap="round"
              />
            </g>
          ))}
          <rect
            x="128"
            y="23"
            width="128"
            height="75"
            rx="5"
            fill="url(#steel)"
            stroke="#898782"
          />
          <rect
            x="134"
            y="29"
            width="116"
            height="63"
            rx="4"
            fill="#120e09"
            stroke="#070706"
            strokeWidth="4"
          />
          {[0, 1].map((idx) => (
            <g
              key={idx}
              transform="translate(143 40) scale(1 1.4)"
              stroke="#ffb31e"
              fill="#ffb31e"
              filter={idx ? "none" : "url(#glow)"}
              strokeWidth="3.1"
            >
              {nums.split("").map((n, i) => (
                <g
                  key={i}
                  transform={
                    "translate(" + (i * 24 + (i >= 2 ? 8 : 0)) + ",0) skewX(-4)"
                  }
                >
                  {Object.keys(segments).map((s) => (
                    <path
                      key={s}
                      d={segments[s]}
                      opacity={digits[n].includes(s) ? 1 : 0.08}
                    />
                  ))}
                </g>
              ))}
              <circle cx="47" cy="8" r="1" />
              <circle cx="46" cy="21" r="1" />
            </g>
          ))}
          <rect
            x="128"
            y="106"
            width="128"
            height="62"
            rx="5"
            fill="url(#face)"
            stroke="#737270"
          />
          {[0, 1, 2, 3].map((i) => (
            <g key={i} transform={"translate(" + (137 + 29 * i) + " 116)"}>
              <rect width="23" height="41" rx="3" fill="black" />
              <rect
                x="2"
                y="1"
                width="19"
                height="35"
                rx="3"
                fill="url(#steel)"
                stroke="#8e8e86"
              />
              <rect x="6" y="8" width="11" height="15" fill="#151617" />
              <rect
                x="8"
                y="9"
                width="7"
                height="11"
                fill={i === 2 ? "#ffb329" : "#d2cec3"}
              />
              <path d="M6 29h11" stroke="#121415" strokeWidth="3" />
            </g>
          ))}
          <rect
            x="265"
            y="23"
            width="80"
            height="86"
            rx="4"
            fill="url(#face)"
            stroke="#79746b"
          />
          <circle
            cx="305"
            cy="66"
            r="32"
            fill="#131416"
            stroke="#111"
            strokeWidth="3"
          />
          <circle
            cx="305"
            cy="64"
            r="32"
            fill="none"
            stroke="#f0ac33"
            strokeWidth="5"
            strokeDasharray="3 4"
          />
          <circle
            cx="305"
            cy="64"
            r="24"
            fill="#730e0e"
            stroke="#111"
            strokeWidth="2"
          />
          <circle cx="305" cy="59" r="22" fill="#df3728" stroke="#ff7564" />
          <path
            d="M292 59h26M305 46v26"
            stroke="#ff7261"
            strokeWidth="2"
            opacity=".75"
          />
          <rect
            x="265"
            y="116"
            width="80"
            height="52"
            rx="4"
            fill="#17191a"
            stroke="#78746d"
          />
          {[0, 1, 2].map((i) => (
            <g key={i} transform={"translate(" + (281 + i * 24) + " 131)"}>
              <circle r="7" fill="#07090a" />
              <circle r="4.5" fill={i === 0 ? "#65e9ab" : "#ffba38"} />
            </g>
          ))}
          <rect x="273" y="147" width="64" height="12" fill="url(#warning)" />
        </g>
      </g>
    </svg>
  );
}
