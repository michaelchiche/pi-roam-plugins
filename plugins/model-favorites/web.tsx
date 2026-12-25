import { defineFacet, Translations } from "@earendil-works/pi-roam/v1";
import { Components, componentOf } from "@earendil-works/pi-roam/v1/web";
import { ModelPicker } from "@earendil-works/pi-roam/v1/web/providers";
import { labels } from "./stars.tsx";
import { ModelPickerView } from "./vendor/model-picker.tsx";

export default defineFacet((_host, self) => {
	self.contribute(Components, [componentOf(ModelPicker, ModelPickerView, { replaces: true })]);
	self.contribute(Translations, labels.translations);
});
