// Copied as worker.ts ONLY to the temporary browser fixture. Two solid PNGs, orange (160×95) and green (215×145).
import { defineFacet, obj } from "@earendil-works/pi-roam/v1";
import { defineTool, HarnessPlugins } from "@earendil-works/pi-roam/v1/worker/harness";
export default defineFacet((_host, self) => {
	self.contribute(HarnessPlugins, [
		{
			name: "vis.samples.fake",
			tools: [
				defineTool({
					name: "gallery",
					description: "Fixtures only",
					direct: true,
					parameters: obj({}),
					execute: async () => ({
						output: [
							{
								type: "image",
								mimeType: "image/png",
								data: "iVBORw0KGgoAAAANSUhEUgAAAKAAAABfAQMAAABVxV6iAAAAA1BMVEXphQBHvbr7AAAAF0lEQVR42mNgGAWjYBSMglEwCkbBEAYAB8sAAbziWmUAAAAASUVORK5CYII=",
							},
							{
								type: "image",
								mimeType: "image/png",
								data: "iVBORw0KGgoAAAANSUhEUgAAANcAAACRAQMAAABqsr+HAAAAA1BMVEUispnDk0iOAAAAG0lEQVR42u3BAQ0AAADCoPdPbQ43oAAAAIBnAw/cAAF+BOTfAAAAAElFTkSuQmCC",
							},
						],
					}),
				}),
			],
		},
	]);
});
