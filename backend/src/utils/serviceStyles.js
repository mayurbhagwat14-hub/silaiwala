/**
 * Service.selectedStyles is a copy of the admin category's styles, taken when the tailor
 * added the service. Photos / descriptions the admin adds or changes later never reach that
 * copy, so fill them from the (populated) category when a service is sent to an app.
 * The tailor's choice of styles is not changed. Accepts lean objects and documents.
 */
const keyOf = (name) => String(name || "").trim().toLowerCase();

function withCategoryStyles(service) {
  const styles = service?.selectedStyles;
  const adminStyles = service?.category?.styles;
  if (!styles?.length || !adminStyles?.length) return service;

  const byName = new Map(adminStyles.map((s) => [keyOf(s.name), s]));
  styles.forEach((style) => {
    const admin = byName.get(keyOf(style.name));
    if (!admin) return;
    if (admin.image) style.image = admin.image;
    if (admin.description) style.description = admin.description;
  });
  return service;
}

module.exports = { withCategoryStyles };
