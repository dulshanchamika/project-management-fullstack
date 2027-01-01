const LEFT_NODES = [20, 32, 44];
const MID_NODES = [13, 25.5, 38.5, 51];
const RIGHT_NODES = [25.5, 38.5];

const BrandLogo = ({ className = "size-8" }) => (
    <svg
        viewBox="0 0 64 64"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        className={className}
        aria-label="Nexora logo"
    >
        <defs>
            <linearGradient
                id="nexora-grad"
                x1="10"
                y1="54"
                x2="54"
                y2="12"
                gradientUnits="userSpaceOnUse"
            >
                <stop offset="0%" stopColor="#1D4ED8" />
                <stop offset="45%" stopColor="#3B5BF5" />
                <stop offset="100%" stopColor="#A674FA" />
            </linearGradient>
        </defs>

        {/* Connections: left -> middle */}
        <g stroke="url(#nexora-grad)" strokeWidth="2.1" strokeLinecap="round">
            {LEFT_NODES.map((ly) =>
                MID_NODES.map((my) => (
                    <line key={`l-${ly}-m-${my}`} x1="15" y1={ly} x2="32" y2={my} />
                ))
            )}
            {/* Connections: middle -> right */}
            {MID_NODES.map((my) =>
                RIGHT_NODES.map((ry) => (
                    <line key={`m-${my}-r-${ry}`} x1="32" y1={my} x2="49" y2={ry} />
                ))
            )}
        </g>

        {/* Nodes */}
        <g fill="url(#nexora-grad)">
            {LEFT_NODES.map((y) => (
                <circle key={`l-${y}`} cx="15" cy={y} r="4.2" />
            ))}
            {MID_NODES.map((y) => (
                <circle key={`m-${y}`} cx="32" cy={y} r="4.2" />
            ))}
            {RIGHT_NODES.map((y) => (
                <circle key={`r-${y}`} cx="49" cy={y} r="4.2" />
            ))}
        </g>
    </svg>
);

export default BrandLogo;
