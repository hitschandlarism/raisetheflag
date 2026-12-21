import type { ReactNode } from 'react';

interface FlagSvgProps {
  code: string;
  className?: string;
  title?: string;
}

function renderFlagArtwork(code: string): ReactNode {
  switch (code) {
    case 'US':
      return (
        <>
          <rect width="60" height="40" fill="#B22234" />
          {[1, 3, 5, 7, 9, 11].map((i) => (
            <rect key={i} y={(40 / 13) * i} width="60" height={40 / 13} fill="#FFFFFF" />
          ))}
          <rect width="26" height={(40 / 13) * 7} fill="#3C3B6E" />
          {[4, 10, 16, 22].map((x) =>
            [4, 10, 16].map((y) => <circle key={`${x}-${y}`} cx={x} cy={y} r="1.2" fill="#FFFFFF" />),
          )}
        </>
      );
    case 'IN':
      return (
        <>
          <rect width="60" height="13.4" y="0" fill="#FF9933" />
          <rect width="60" height="13.4" y="13.3" fill="#FFFFFF" />
          <rect width="60" height="13.4" y="26.6" fill="#138808" />
          <circle cx="30" cy="20" r="4.6" fill="none" stroke="#000080" strokeWidth="1.2" />
          <circle cx="30" cy="20" r="1.1" fill="#000080" />
          {[0, 30, 60, 90, 120, 150].map((deg) => (
            <line
              key={deg}
              x1="30"
              y1="15.6"
              x2="30"
              y2="24.4"
              stroke="#000080"
              strokeWidth="0.6"
              transform={`rotate(${deg} 30 20)`}
            />
          ))}
        </>
      );
    case 'GB':
      return (
        <>
          <rect width="60" height="40" fill="#012169" />
          <path d="M0,0 L60,40 M60,0 L0,40" stroke="#FFFFFF" strokeWidth="7" />
          <path d="M0,0 L60,40 M60,0 L0,40" stroke="#C8102E" strokeWidth="3.5" />
          <path d="M30,0 V40 M0,20 H60" stroke="#FFFFFF" strokeWidth="11" />
          <path d="M30,0 V40 M0,20 H60" stroke="#C8102E" strokeWidth="6.5" />
        </>
      );
    case 'JP':
      return (
        <>
          <rect width="60" height="40" fill="#FFFFFF" />
          <circle cx="30" cy="20" r="11" fill="#BC002D" />
        </>
      );
    case 'FR':
      return (
        <>
          <rect width="20" height="40" x="0" fill="#0055A4" />
          <rect width="20" height="40" x="20" fill="#FFFFFF" />
          <rect width="20" height="40" x="40" fill="#EF4135" />
        </>
      );
    case 'DE':
      return (
        <>
          <rect width="60" height="13.4" y="0" fill="#111111" />
          <rect width="60" height="13.4" y="13.3" fill="#DD0000" />
          <rect width="60" height="13.4" y="26.6" fill="#FFCE00" />
        </>
      );
    case 'IT':
      return (
        <>
          <rect width="20" height="40" x="0" fill="#009246" />
          <rect width="20" height="40" x="20" fill="#FFFFFF" />
          <rect width="20" height="40" x="40" fill="#CE2B37" />
        </>
      );
    case 'BR':
      return (
        <>
          <rect width="60" height="40" fill="#009B3A" />
          <polygon points="30,5 54,20 30,35 6,20" fill="#FFDF00" />
          <circle cx="30" cy="20" r="8.5" fill="#002776" />
          <path d="M22,19 Q30,15 38,22" fill="none" stroke="#FFFFFF" strokeWidth="1.6" />
        </>
      );
    case 'CA':
      return (
        <>
          <rect width="15" height="40" x="0" fill="#FF0000" />
          <rect width="30" height="40" x="15" fill="#FFFFFF" />
          <rect width="15" height="40" x="45" fill="#FF0000" />
          <polygon
            points="30,8 32,14 37,12 35,18 40,19 36,23 37,26 31,25 31,32 29,32 29,25 23,26 24,23 20,19 25,18 23,12 28,14"
            fill="#FF0000"
          />
        </>
      );
    case 'AU':
      return (
        <>
          <rect width="60" height="40" fill="#00008B" />
          <rect width="28" height="20" fill="#012169" />
          <path d="M0,0 L28,20 M28,0 L0,20" stroke="#FFFFFF" strokeWidth="3.5" />
          <path d="M0,0 L28,20 M28,0 L0,20" stroke="#C8102E" strokeWidth="1.8" />
          <path d="M14,0 V20 M0,10 H28" stroke="#FFFFFF" strokeWidth="5.5" />
          <path d="M14,0 V20 M0,10 H28" stroke="#C8102E" strokeWidth="3.2" />
          <circle cx="15" cy="30" r="3" fill="#FFFFFF" />
          <circle cx="44" cy="11" r="1.8" fill="#FFFFFF" />
          <circle cx="51" cy="18" r="1.8" fill="#FFFFFF" />
          <circle cx="45" cy="27" r="2.1" fill="#FFFFFF" />
          <circle cx="38" cy="20" r="1.6" fill="#FFFFFF" />
        </>
      );
    case 'NZ':
      return (
        <>
          <rect width="60" height="40" fill="#00247D" />
          <rect width="28" height="20" fill="#012169" />
          <path d="M0,0 L28,20 M28,0 L0,20" stroke="#FFFFFF" strokeWidth="3.5" />
          <path d="M0,0 L28,20 M28,0 L0,20" stroke="#C8102E" strokeWidth="1.8" />
          <path d="M14,0 V20 M0,10 H28" stroke="#FFFFFF" strokeWidth="5.5" />
          <path d="M14,0 V20 M0,10 H28" stroke="#C8102E" strokeWidth="3.2" />
          <circle cx="44" cy="10" r="2.2" fill="#CC142B" stroke="#FFFFFF" strokeWidth="0.9" />
          <circle cx="51" cy="17" r="2.2" fill="#CC142B" stroke="#FFFFFF" strokeWidth="0.9" />
          <circle cx="45" cy="28" r="2.4" fill="#CC142B" stroke="#FFFFFF" strokeWidth="0.9" />
          <circle cx="38" cy="19" r="2.0" fill="#CC142B" stroke="#FFFFFF" strokeWidth="0.9" />
        </>
      );
    case 'KR':
      return (
        <>
          <rect width="60" height="40" fill="#FFFFFF" />
          <circle cx="30" cy="20" r="8.5" fill="#CD2E3A" />
          <path d="M21.5,20 A8.5,8.5 0 0,0 38.5,20 A4.25,4.25 0 0,0 30,20 A4.25,4.25 0 0,1 21.5,20 Z" fill="#0047A0" />
          <path d="M13,9 L18,14 M47,9 L42,14 M13,31 L18,26 M47,31 L42,26" stroke="#111111" strokeWidth="3" />
        </>
      );
    case 'CN':
      return (
        <>
          <rect width="60" height="40" fill="#DE2910" />
          <polygon points="12,7 14,13 20,13 15,17 17,23 12,19 7,23 9,17 4,13 10,13" fill="#FFDE00" />
          <circle cx="24" cy="8" r="1.5" fill="#FFDE00" />
          <circle cx="27" cy="13" r="1.5" fill="#FFDE00" />
          <circle cx="27" cy="19" r="1.5" fill="#FFDE00" />
          <circle cx="24" cy="24" r="1.5" fill="#FFDE00" />
        </>
      );
    case 'ES':
      return (
        <>
          <rect width="60" height="10" y="0" fill="#AA151B" />
          <rect width="60" height="20" y="10" fill="#F1BF00" />
          <rect width="60" height="10" y="30" fill="#AA151B" />
          <rect x="13" y="15" width="6" height="10" rx="2" fill="#AA151B" />
        </>
      );
    case 'PT':
      return (
        <>
          <rect width="23" height="40" x="0" fill="#006600" />
          <rect width="37" height="40" x="23" fill="#FF0000" />
          <circle cx="23" cy="20" r="6.8" fill="#FFCC00" />
          <circle cx="23" cy="20" r="4.2" fill="#FFFFFF" stroke="#CC0000" strokeWidth="1.6" />
        </>
      );
    case 'MX':
      return (
        <>
          <rect width="20" height="40" x="0" fill="#006847" />
          <rect width="20" height="40" x="20" fill="#FFFFFF" />
          <rect width="20" height="40" x="40" fill="#CE1126" />
          <circle cx="30" cy="20" r="4.2" fill="#8C5A2B" />
        </>
      );
    case 'AR':
      return (
        <>
          <rect width="60" height="13.4" y="0" fill="#74ACDF" />
          <rect width="60" height="13.4" y="13.3" fill="#FFFFFF" />
          <rect width="60" height="13.4" y="26.6" fill="#74ACDF" />
          <circle cx="30" cy="20" r="4.2" fill="#F6B40E" />
        </>
      );
    case 'NL':
      return (
        <>
          <rect width="60" height="13.4" y="0" fill="#AE1C28" />
          <rect width="60" height="13.4" y="13.3" fill="#FFFFFF" />
          <rect width="60" height="13.4" y="26.6" fill="#21468B" />
        </>
      );
    case 'BE':
      return (
        <>
          <rect width="20" height="40" x="0" fill="#111111" />
          <rect width="20" height="40" x="20" fill="#FDDA24" />
          <rect width="20" height="40" x="40" fill="#EF3340" />
        </>
      );
    case 'CH':
      return (
        <>
          <rect width="60" height="40" fill="#D52B1E" />
          <rect x="26" y="8" width="8" height="24" fill="#FFFFFF" />
          <rect x="18" y="16" width="24" height="8" fill="#FFFFFF" />
        </>
      );
    case 'SE':
      return (
        <>
          <rect width="60" height="40" fill="#006AA7" />
          <rect x="18" y="0" width="8" height="40" fill="#FECC00" />
          <rect x="0" y="16" width="60" height="8" fill="#FECC00" />
        </>
      );
    case 'NO':
      return (
        <>
          <rect width="60" height="40" fill="#BA0C2F" />
          <rect x="17" y="0" width="10" height="40" fill="#FFFFFF" />
          <rect x="0" y="15" width="60" height="10" fill="#FFFFFF" />
          <rect x="19.5" y="0" width="5" height="40" fill="#00205B" />
          <rect x="0" y="17.5" width="60" height="5" fill="#00205B" />
        </>
      );
    case 'FI':
      return (
        <>
          <rect width="60" height="40" fill="#FFFFFF" />
          <rect x="17" y="0" width="9" height="40" fill="#003580" />
          <rect x="0" y="15.5" width="60" height="9" fill="#003580" />
        </>
      );
    case 'DK':
      return (
        <>
          <rect width="60" height="40" fill="#C60C30" />
          <rect x="18" y="0" width="7" height="40" fill="#FFFFFF" />
          <rect x="0" y="16.5" width="60" height="7" fill="#FFFFFF" />
        </>
      );
    case 'IS':
      return (
        <>
          <rect width="60" height="40" fill="#02529C" />
          <rect x="17" y="0" width="10" height="40" fill="#FFFFFF" />
          <rect x="0" y="15" width="60" height="10" fill="#FFFFFF" />
          <rect x="19.5" y="0" width="5" height="40" fill="#DC1E35" />
          <rect x="0" y="17.5" width="60" height="5" fill="#DC1E35" />
        </>
      );
    case 'IE':
      return (
        <>
          <rect width="20" height="40" x="0" fill="#169B62" />
          <rect width="20" height="40" x="20" fill="#FFFFFF" />
          <rect width="20" height="40" x="40" fill="#FF883E" />
        </>
      );
    case 'PL':
      return (
        <>
          <rect width="60" height="20" y="0" fill="#FFFFFF" />
          <rect width="60" height="20" y="20" fill="#DC143C" />
        </>
      );
    case 'UA':
      return (
        <>
          <rect width="60" height="20" y="0" fill="#0057B7" />
          <rect width="60" height="20" y="20" fill="#FFD700" />
        </>
      );
    case 'RU':
      return (
        <>
          <rect width="60" height="13.4" y="0" fill="#FFFFFF" />
          <rect width="60" height="13.4" y="13.3" fill="#0039A6" />
          <rect width="60" height="13.4" y="26.6" fill="#D52B1E" />
        </>
      );
    case 'AT':
      return (
        <>
          <rect width="60" height="13.4" y="0" fill="#ED2939" />
          <rect width="60" height="13.4" y="13.3" fill="#FFFFFF" />
          <rect width="60" height="13.4" y="26.6" fill="#ED2939" />
        </>
      );
    case 'HU':
      return (
        <>
          <rect width="60" height="13.4" y="0" fill="#CD2A3E" />
          <rect width="60" height="13.4" y="13.3" fill="#FFFFFF" />
          <rect width="60" height="13.4" y="26.6" fill="#436F4D" />
        </>
      );
    case 'RO':
      return (
        <>
          <rect width="20" height="40" x="0" fill="#002B7F" />
          <rect width="20" height="40" x="20" fill="#FCD116" />
          <rect width="20" height="40" x="40" fill="#CE1126" />
        </>
      );
    case 'BG':
      return (
        <>
          <rect width="60" height="13.4" y="0" fill="#FFFFFF" />
          <rect width="60" height="13.4" y="13.3" fill="#00966E" />
          <rect width="60" height="13.4" y="26.6" fill="#D62612" />
        </>
      );
    case 'TR':
      return (
        <>
          <rect width="60" height="40" fill="#E30A17" />
          <circle cx="24" cy="20" r="10" fill="#FFFFFF" />
          <circle cx="26.5" cy="20" r="8" fill="#E30A17" />
          <polygon points="35,20 38,21 36,18.5 39,17 36,17 35,14 34,17 31,17 33.5,19 32.5,22" fill="#FFFFFF" />
        </>
      );
    case 'GR':
      return (
        <>
          <rect width="60" height="40" fill="#0D5EAF" />
          {[1, 3, 5, 7].map((i) => (
            <rect key={i} y={(40 / 9) * i} width="60" height={40 / 9} fill="#FFFFFF" />
          ))}
          <rect width="22" height="22" fill="#0D5EAF" />
          <rect x="8.8" y="0" width="4.4" height="22" fill="#FFFFFF" />
          <rect x="0" y="8.8" width="22" height="4.4" fill="#FFFFFF" />
        </>
      );
    case 'ZA':
      return (
        <>
          <rect width="60" height="20" y="0" fill="#E03C31" />
          <rect width="60" height="20" y="20" fill="#001489" />
          <path d="M0,0 L26,20 L0,40" fill="none" stroke="#FFFFFF" strokeWidth="10" />
          <path d="M0,20 H60" stroke="#FFFFFF" strokeWidth="10" />
          <path d="M0,0 L26,20 L0,40 M26,20 H60" fill="none" stroke="#007749" strokeWidth="6" />
          <polygon points="0,7 16,20 0,33" fill="#FFB81C" />
          <polygon points="0,11 11,20 0,29" fill="#000000" />
        </>
      );
    case 'NG':
      return (
        <>
          <rect width="20" height="40" x="0" fill="#008751" />
          <rect width="20" height="40" x="20" fill="#FFFFFF" />
          <rect width="20" height="40" x="40" fill="#008751" />
        </>
      );
    case 'GH':
      return (
        <>
          <rect width="60" height="13.4" y="0" fill="#CF0921" />
          <rect width="60" height="13.4" y="13.3" fill="#FCD116" />
          <rect width="60" height="13.4" y="26.6" fill="#006B3D" />
          <polygon points="30,14 31.8,19 37,19 32.8,22 34.4,27 30,24 25.6,27 27.2,22 23,19 28.2,19" fill="#111111" />
        </>
      );
    case 'KE':
      return (
        <>
          <rect width="60" height="11" y="0" fill="#111111" />
          <rect width="60" height="2" y="11" fill="#FFFFFF" />
          <rect width="60" height="14" y="13" fill="#BB0000" />
          <rect width="60" height="2" y="27" fill="#FFFFFF" />
          <rect width="60" height="11" y="29" fill="#006600" />
          <ellipse cx="30" cy="20" rx="5.5" ry="10.5" fill="#BB0000" stroke="#FFFFFF" strokeWidth="1.2" />
        </>
      );
    case 'EG':
      return (
        <>
          <rect width="60" height="13.4" y="0" fill="#CE1126" />
          <rect width="60" height="13.4" y="13.3" fill="#FFFFFF" />
          <rect width="60" height="13.4" y="26.6" fill="#111111" />
          <circle cx="30" cy="20" r="3.4" fill="#C09300" />
        </>
      );
    case 'MA':
      return (
        <>
          <rect width="60" height="40" fill="#C1272D" />
          <polygon
            points="30,11 32.5,18.5 40.5,18.5 34,23 36.5,30.5 30,26 23.5,30.5 26,23 19.5,18.5 27.5,18.5"
            fill="none"
            stroke="#006233"
            strokeWidth="2"
          />
        </>
      );
    case 'SA':
      return (
        <>
          <rect width="60" height="40" fill="#006C35" />
          <rect x="14" y="14" width="32" height="5" rx="2" fill="#FFFFFF" />
          <rect x="18" y="25" width="24" height="2.4" fill="#FFFFFF" />
        </>
      );
    case 'AE':
      return (
        <>
          <rect width="60" height="13.4" y="0" fill="#00732F" />
          <rect width="60" height="13.4" y="13.3" fill="#FFFFFF" />
          <rect width="60" height="13.4" y="26.6" fill="#111111" />
          <rect width="16" height="40" fill="#FF0000" />
        </>
      );
    case 'IL':
      return (
        <>
          <rect width="60" height="40" fill="#FFFFFF" />
          <rect y="5" width="60" height="5" fill="#0038B8" />
          <rect y="30" width="60" height="5" fill="#0038B8" />
          <polygon points="30,12 37,24 23,24" fill="none" stroke="#0038B8" strokeWidth="1.8" />
          <polygon points="30,28 37,16 23,16" fill="none" stroke="#0038B8" strokeWidth="1.8" />
        </>
      );
    case 'PK':
      return (
        <>
          <rect width="15" height="40" fill="#FFFFFF" />
          <rect x="15" width="45" height="40" fill="#01411C" />
          <circle cx="37" cy="20" r="9.5" fill="#FFFFFF" />
          <circle cx="40" cy="18" r="8" fill="#01411C" />
          <polygon points="44,12 45.2,15.5 48.8,15.5 45.8,17.5 47,21 44,18.8 41,21 42.2,17.5 39.2,15.5 42.8,15.5" fill="#FFFFFF" />
        </>
      );
    case 'BD':
      return (
        <>
          <rect width="60" height="40" fill="#006A4E" />
          <circle cx="27" cy="20" r="11" fill="#F42A41" />
        </>
      );
    case 'SG':
      return (
        <>
          <rect width="60" height="20" y="0" fill="#EF3340" />
          <rect width="60" height="20" y="20" fill="#FFFFFF" />
          <circle cx="14" cy="10" r="6.2" fill="#FFFFFF" />
          <circle cx="16.2" cy="10" r="5.2" fill="#EF3340" />
        </>
      );
    case 'MY':
      return (
        <>
          <rect width="60" height="40" fill="#CC0001" />
          {[1, 3, 5, 7, 9, 11, 13].map((i) => (
            <rect key={i} y={(40 / 14) * i} width="60" height={40 / 14} fill="#FFFFFF" />
          ))}
          <rect width="28" height="22" fill="#010066" />
          <circle cx="12" cy="11" r="6.5" fill="#FFCC00" />
          <circle cx="14.2" cy="11" r="5.3" fill="#010066" />
          <circle cx="19" cy="11" r="2.6" fill="#FFCC00" />
        </>
      );
    case 'ID':
      return (
        <>
          <rect width="60" height="20" y="0" fill="#CE1126" />
          <rect width="60" height="20" y="20" fill="#FFFFFF" />
        </>
      );
    case 'PH':
      return (
        <>
          <rect width="60" height="20" y="0" fill="#0038A8" />
          <rect width="60" height="20" y="20" fill="#CE1126" />
          <polygon points="0,0 26,20 0,40" fill="#FFFFFF" />
          <circle cx="9.5" cy="20" r="4.2" fill="#FCD116" />
        </>
      );
    case 'TH':
      return (
        <>
          <rect width="60" height="6.6" y="0" fill="#A51931" />
          <rect width="60" height="6.6" y="6.6" fill="#F4F5F8" />
          <rect width="60" height="13.6" y="13.2" fill="#2D2A4A" />
          <rect width="60" height="6.6" y="26.8" fill="#F4F5F8" />
          <rect width="60" height="6.6" y="33.4" fill="#A51931" />
        </>
      );
    case 'VN':
      return (
        <>
          <rect width="60" height="40" fill="#DA251D" />
          <polygon points="30,8 33,17 42,17 35,22 37,31 30,26 23,31 25,22 18,17 27,17" fill="#FFFF00" />
        </>
      );
    case 'TW':
      return (
        <>
          <rect width="60" height="40" fill="#FE0000" />
          <rect width="30" height="20" fill="#000095" />
          <circle cx="15" cy="10" r="5.5" fill="#FFFFFF" />
        </>
      );
    case 'HK':
      return (
        <>
          <rect width="60" height="40" fill="#DE2910" />
          <circle cx="30" cy="20" r="8.5" fill="none" stroke="#FFFFFF" strokeWidth="2.4" strokeDasharray="6 4" />
        </>
      );
    case 'CO':
      return (
        <>
          <rect width="60" height="20" y="0" fill="#FCD116" />
          <rect width="60" height="10" y="20" fill="#003893" />
          <rect width="60" height="10" y="30" fill="#CE1126" />
        </>
      );
    case 'CL':
      return (
        <>
          <rect width="60" height="20" y="0" fill="#FFFFFF" />
          <rect width="60" height="20" y="20" fill="#D52B1E" />
          <rect width="20" height="20" fill="#0039A6" />
          <polygon points="10,4 11.7,9 17,9 12.7,12 14.3,17 10,14 5.7,17 7.3,12 3,9 8.3,9" fill="#FFFFFF" />
        </>
      );
    case 'PE':
      return (
        <>
          <rect width="20" height="40" x="0" fill="#D91023" />
          <rect width="20" height="40" x="20" fill="#FFFFFF" />
          <rect width="20" height="40" x="40" fill="#D91023" />
        </>
      );
    case 'CZ':
      return (
        <>
          <rect width="60" height="20" y="0" fill="#FFFFFF" />
          <rect width="60" height="20" y="20" fill="#D7141A" />
          <polygon points="0,0 30,20 0,40" fill="#11457E" />
        </>
      );
    case 'HR':
      return (
        <>
          <rect width="60" height="13.4" y="0" fill="#FF0000" />
          <rect width="60" height="13.4" y="13.3" fill="#FFFFFF" />
          <rect width="60" height="13.4" y="26.6" fill="#171796" />
          <rect x="25" y="14" width="10" height="12" fill="#FF0000" stroke="#FFFFFF" strokeWidth="1" />
        </>
      );
    case 'RS':
      return (
        <>
          <rect width="60" height="13.4" y="0" fill="#C6363C" />
          <rect width="60" height="13.4" y="13.3" fill="#0C4076" />
          <rect width="60" height="13.4" y="26.6" fill="#FFFFFF" />
          <rect x="15" y="13" width="8" height="12" rx="3" fill="#C6363C" stroke="#EAB308" strokeWidth="1" />
        </>
      );
    default: {
      const upper = (code || '??').toUpperCase().slice(0, 2);
      return (
        <>
          <rect width="60" height="40" fill="#334155" />
          <text
            x="30"
            y="25"
            textAnchor="middle"
            fill="#FFFFFF"
            fontSize="16"
            fontWeight="700"
            fontFamily="ui-sans-serif, system-ui, sans-serif"
          >
            {upper}
          </text>
        </>
      );
    }
  }
}

export function FlagSvg({ code, className = 'w-6 h-4 rounded-[2px]', title }: FlagSvgProps) {
  const cleanCode = (code || '').toUpperCase();
  return (
    <svg
      viewBox="0 0 60 40"
      className={`shrink-0 shadow-[0_0_0_1px_rgba(15,23,42,0.12)] overflow-hidden ${className}`}
      role="img"
      aria-label={title || `${cleanCode} flag`}
    >
      {renderFlagArtwork(cleanCode)}
    </svg>
  );
}
