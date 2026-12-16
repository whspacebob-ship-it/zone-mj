import { tr } from "./i18n.js";
class AreaError extends Error {}

// In Foundry 14 PF2e models spell areas as regions. Document membership
// lets the system apply its own wall and level checks.
function inRegion(region, token) {
  if (typeof token.testInsideRegion === "function") return token.testInsideRegion(region);
  if (typeof region.tokens?.has === "function") return region.tokens.has(token);
  throw new AreaError(tr("Le système ne fournit pas le calcul de cette région.", "The system cannot determine which tokens are inside this region."));
}

function topLeftKey(point) {
  return Math.round(point.x * 100) + ":" + Math.round(point.y * 100);
}

function pointsFor(token, grid, gridless) {
  if (!gridless) {
    const offsets = token.object?.footprint;
    if (Array.isArray(offsets) && offsets.length && grid.getCenterPoint) {
      return offsets.map(offset => grid.getCenterPoint(offset));
    }
  }
  // Sample large gridless tokens once per nominal square. Small tokens use
  // the center of their own bounds. The v13 template shape is origin-relative.
  const cell = grid.size || canvas.dimensions?.size;
  const bounds = token.bounds ?? token.object?.bounds ?? {
    x: token.x, y: token.y, width: token.width * cell, height: token.height * cell
  };
  const nx = Math.max(1, Math.ceil(bounds.width / cell));
  const ny = Math.max(1, Math.ceil(bounds.height / cell));
  if (!Number.isFinite(nx * ny) || nx * ny > 10000) {
    throw new AreaError(tr("Dimensions de pion ou de grille invalides.", "Invalid token or grid dimensions."));
  }
  const points = [];
  for (let row = 0; row < ny; row++) {
    for (let col = 0; col < nx; col++) {
      points.push({
        x: bounds.x + bounds.width * (col + 0.5) / nx,
        y: bounds.y + bounds.height * (row + 0.5) / ny
      });
    }
  }
  return points;
}

async function measuredTargets(doc, candidates, scene, grid) {
  const gridless = grid.isGridless ?? scene.grid?.type === 0;
  // createMeasuredTemplate may precede the placeable's first draw.
  let object;
  for (let i = 0; i < 25; i++) {
    if (canvas.scene !== scene || !canvas.ready) throw new AreaError(tr("La scène a changé.", "The scene has changed."));
    object = doc.object ?? canvas.templates?.get?.(doc.id);
    if (object?.shape && object.drawn !== false) break;
    await new Promise(resolve => setTimeout(resolve, 40));
  }
  if (!object?.shape || object.drawn === false) throw new AreaError(tr("Le gabarit n’est pas encore dessiné. Réessayez une fois la zone visible.", "The template has not been drawn yet. Try again once the area is visible."));
  const origin = {x: doc.x, y: doc.y};
  let cells;
  if (!gridless && grid.getTopLeftPoint && typeof object._getGridHighlightPositions === "function") {
    // PF2e on v13 marks blocked squares with { collision: true }.
    const highlights = object._getGridHighlightPositions();
    cells = new Map(highlights.map(p => [topLeftKey(p), p]));
  }
  const backend = globalThis.CONFIG?.Canvas?.polygonBackends?.move;
  const Movement = globalThis.foundry?.canvas?.sources?.PointMovementSource;
  let source;
  try {
    function reached(point) {
      if (cells) {
        const square = cells.get(topLeftKey(grid.getTopLeftPoint(point)));
        if (!square) return false;
        if (typeof square.collision === "boolean") return !square.collision;
      } else if (!object.shape.contains(point.x - origin.x, point.y - origin.y)) return false;
      if (!backend?.testCollision || !Movement || (point.x === origin.x && point.y === origin.y)) return true;
      source ??= new Movement({object});
      return !backend.testCollision(origin, point, {type: "move", mode: "any", source});
    }
    return candidates.filter(t => pointsFor(t, grid, gridless).some(reached));
  } finally {
    source?.destroy?.();
  }
}

/**
 * Return all affected character/NPC documents once per token. Includes the
 * caster, defeated creatures and hidden tokens. Visibility belongs to the caller.
 */
export async function targetsFor(template) {
  const scene = globalThis.canvas?.scene;
  if (!globalThis.canvas?.ready || !scene || !template || template.parent !== scene) {
    throw new Error(tr("Affichez la scène contenant la zone du sort.", "Open the scene containing the spell area."));
  }
  try {
    const tokens = Array.from(scene.tokens.values()).filter(t => ["character", "npc"].includes(t.actor?.type));
    if (template.documentName === "Region" || template.shapes != null) {
      return tokens.filter(t => inRegion(template, t));
    }
    return await measuredTargets(template, tokens, scene, canvas.grid);
  } catch (error) {
    if (error instanceof AreaError) throw error;
    throw new Error(tr("Impossible de calculer les cibles de la zone. Vérifiez la scène et le gabarit.", "Could not identify the targets in the area. Check the scene and template."), {cause: error});
  }
}
