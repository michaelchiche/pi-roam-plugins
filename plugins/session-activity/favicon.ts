// The six dots of WorkingMark, enlarged for a 16px tab. Browser icons don't run the
// page's CSS animation: pre-render one PNG per position, not a canvas per tick.
const dots = [
	[10, 6],
	[22, 6],
	[22, 16],
	[22, 26],
	[10, 26],
	[10, 16],
] as const;

function frames(dark: boolean) {
	const canvas = document.createElement("canvas");
	canvas.width = canvas.height = 32;
	const ctx = canvas.getContext("2d");
	if (!ctx) return [];
	const [head, tail, gold] = dark ? ["#f08f88", "#78b5d4", "#f1be58"] : ["#e48a7a", "#4f8eb3", "#eab65d"];
	const colors = [head, `${gold}44`, `${gold}55`, `${gold}77`, `${tail}99`, `${tail}cc`];
	return dots.map((_, phase) => {
		ctx.clearRect(0, 0, 32, 32);
		for (const [index, [x, y]] of dots.entries()) {
			const offset = (index - phase + dots.length) % dots.length;
			ctx.beginPath();
			ctx.arc(x, y, offset === 0 ? 4.8 : 3.6, 0, 2 * Math.PI);
			ctx.fillStyle = colors[offset];
			ctx.fill();
		}
		return canvas.toDataURL();
	});
}

export function animateFavicon() {
	const dark = window.matchMedia("(prefers-color-scheme: dark)");
	const reduced = window.matchMedia("(prefers-reduced-motion: reduce)");
	const original = document.head.querySelector<HTMLLinkElement>('link[rel~="icon"]');
	const icon = document.createElement("link");
	icon.rel = "icon";
	icon.type = "image/png";
	let timer: number | undefined;
	function start() {
		window.clearInterval(timer);
		const images = frames(dark.matches);
		if (!images.length) return;
		let phase = 0;
		icon.href = images[phase];
		if (reduced.matches) return;
		// Advance one step per tick even when the browser throttles a background tab.
		timer = window.setInterval(() => {
			phase = (phase + 1) % images.length;
			icon.href = images[phase];
		}, 800 / images.length);
	}
	start();
	if (!icon.href) return;
	if (original) original.replaceWith(icon);
	else document.head.append(icon);
	dark.addEventListener("change", start);
	reduced.addEventListener("change", start);
	return () => {
		window.clearInterval(timer);
		dark.removeEventListener("change", start);
		reduced.removeEventListener("change", start);
		if (original) icon.replaceWith(original);
		else icon.remove();
	};
}
