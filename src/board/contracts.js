// Teammate files are optional at dev time. Glob resolves them when they
// exist and leaves these empty when this tree does not include them yet.
const dataModules = import.meta.glob("../data/index.js", { eager: true });
const logicModules = import.meta.glob("../logic/derive.js", { eager: true });
const actionModules = import.meta.glob("../shipments/ShipmentActions.jsx", { eager: true });

export const dataApi = dataModules["../data/index.js"] ?? null;
export const getSummary = logicModules["../logic/derive.js"]?.getSummary ?? null;
export const ShipmentActions = actionModules["../shipments/ShipmentActions.jsx"]?.default ?? null;

export function sessionApiReady(api) {
  return Boolean(
    api &&
      typeof api.useSession === "function" &&
      typeof api.login === "function" &&
      typeof api.logout === "function",
  );
}
