import { editor, obj, plugin, str } from "@earendil-works/pi-roam/v1";

const reports = plugin("satochiche.reports");
export const messages = reports.messages({
	en: { title: "Report", markRead: "Mark as read" },
	fr: { title: "Rapport", markRead: "Marquer comme lu" },
});
export const Report = reports.request("report", {
	version: 1,
	input: obj({ heading: str(), summary: str(), runId: str() }),
	answer: obj({}),
	raisedBy: "agents",
	answeredBy: { atLeast: editor },
	describe: ({ heading }) => heading,
	waiting: "To read",
});
