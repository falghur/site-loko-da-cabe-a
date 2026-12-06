import { createRequire } from "node:module";
import { mkdir, open, readFile, lstat } from "node:fs/promises";
import { join, resolve } from "node:path";
import {
  dateOffset, demoSeedName, deterministicId, ensureOwned, primaryKeyColumns,
} from "./demo-data-common.mjs";

const requireApi = createRequire(new URL("../../../apps/api/package.json", import.meta.url));
const sharp = requireApi("sharp");
const autoScope = "automotive";
const bodyTypes = ["sedan", "hatchback", "suv", "pickup"];
const colors = ["Prata", "Preto", "Branco", "Azul", "Vermelho", "Cinza", "Verde"];
const fuels = ["flex", "gasoline", "diesel", "hybrid", "electric", "ethanol", "other"];
const transmissions = ["manual", "automatic", "cvt", "other"];

function xml(value) {
  return String(value).replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;").replaceAll('"', "&quot;").replaceAll("'", "&apos;");
}

function svgFor(label, category, index) {
  const vehicle = category === "motorcycle"
    ? '<circle cx="370" cy="440" r="76" fill="#22252a"/><circle cx="760" cy="440" r="76" fill="#22252a"/><path d="M370 435 470 330 570 330 660 420 760 435 700 350 620 350 570 270 490 290 430 380Z" fill="#9b704f" stroke="#27292d" stroke-width="18" stroke-linejoin="round"/><path d="M526 270h80l48 38H495z" fill="#626970"/>'
    : category === "other"
      ? '<rect x="260" y="245" width="620" height="250" rx="44" fill="#c7c4bc" stroke="#27292d" stroke-width="16"/><rect x="365" y="300" width="180" height="110" rx="16" fill="#606970"/><rect x="570" y="300" width="200" height="110" rx="16" fill="#606970"/><circle cx="390" cy="490" r="58" fill="#22252a"/><circle cx="750" cy="490" r="58" fill="#22252a"/>'
      : '<ellipse cx="560" cy="496" rx="400" ry="25" fill="#27292d" opacity=".16"/><path d="M170 454 230 366 390 330 480 240Q495 226 520 226H720Q745 226 765 252L850 352 970 384 1000 430V476H170Z" fill="#c7c4bc" stroke="#27292d" stroke-width="14" stroke-linejoin="round"/><path d="m455 330 62-78h196l72 78Z" fill="#52606a"/><circle cx="340" cy="460" r="65" fill="#22252a" stroke="#81858a" stroke-width="12"/><circle cx="340" cy="460" r="27" fill="#d8d4cc"/><circle cx="820" cy="460" r="65" fill="#22252a" stroke="#81858a" stroke-width="12"/><circle cx="820" cy="460" r="27" fill="#d8d4cc"/>';
  return '<svg xmlns="http://www.w3.org/2000/svg" width="1120" height="630" viewBox="0 0 1120 630"><defs><linearGradient id="bg" x1="0" x2="1" y1="0" y2="1"><stop stop-color="#f2eee6"/><stop offset="1" stop-color="#d4d0c8"/></linearGradient></defs><rect width="1120" height="630" fill="url(#bg)"/><rect x="38" y="38" width="1044" height="554" rx="26" fill="none" stroke="#ad7957" stroke-width="2"/><rect x="72" y="78" width="280" height="20" rx="10" fill="#ad7957"/><rect x="370" y="78" width="' + (100 + index % 7 * 20) + '" height="20" rx="10" fill="#77777a" opacity=".45"/>' + vehicle + '<rect x="72" y="542" width="420" height="8" rx="4" fill="#27292d" opacity=".55"/></svg>';
}

async function writeObject(root, key, data) {
  const path = join(root, key);
  let handle;
  try {
    handle = await open(path, "wx", 0o600);
    await handle.writeFile(data);
    await handle.sync();
    await handle.close();
    return;
  } catch (error) {
    await handle?.close();
    if (error?.code !== "EEXIST") throw error;
    const current = await readFile(path);
    if (!current.equals(data)) throw new Error("Objeto de mídia existente difere do placeholder determinístico; preservado: " + key + ".");
  }
}

async function imageVariants(svg, id, root) {
  const variants = [];
  for (const variant of [
    { name: "main", width: 1280, height: 720 },
    { name: "medium", width: 800, height: 450 },
    { name: "thumb", width: 320, height: 180 },
  ]) {
    const data = await sharp(Buffer.from(svg)).resize(variant.width, variant.height, { fit: "cover" }).webp({ quality: 82 }).toBuffer();
    const key = id.replaceAll("-", "") + "-" + variant.name + ".webp";
    await writeObject(root, key, data);
    variants.push({ ...variant, key, data });
  }
  return variants;
}

export async function seedAutomotive(client, organizationId, actorId, referenceDate, mediaRoot) {
  const root = resolve(mediaRoot);
  if (!root.startsWith("/") || root === "/") throw new Error("MEDIA_STORAGE_ROOT precisa ser uma pasta absoluta e específica.");
  await mkdir(root, { recursive: true, mode: 0o700 });
  const rootInfo = await lstat(root);
  if (!rootInfo.isDirectory() || rootInfo.isSymbolicLink()) throw new Error("Raiz de mídia local inválida.");

  const add = async (table, key, values, lookupOverride) => {
    const pk = await primaryKeyColumns(client, table);
    const generatedId = values.id ?? (pk.includes("id") && table !== "visit_appointment_events"
      ? deterministicId(demoSeedName, autoScope, organizationId, table, key) : undefined);
    const row = { organization_id: organizationId, ...values, ...(values.id || generatedId ? { id: generatedId } : {}) };
    const lookup = lookupOverride ?? Object.fromEntries(pk.map(column => [column, row[column]]));
    return ensureOwned(client, organizationId, table, lookup, row);
  };
  const addHistoryEvent = async (key, values) => {
    const result = await add("vehicle_events", key, values);
    if (!result.created) {
      const previous = values.previous_state == null ? null : JSON.stringify(values.previous_state);
      const current = JSON.stringify(values.new_state);
      const { rowCount } = await client.query(
        `UPDATE platform.vehicle_events AS e
           SET previous_state=$3::jsonb,new_state=$4::jsonb
         WHERE e.organization_id=$1 AND e.id=$2
           AND EXISTS (SELECT 1 FROM platform.demo_seed_records r
             WHERE r.seed_name=$5 AND r.table_name='vehicle_events' AND r.record_id=e.id)`,
        [organizationId, result.row.id, previous, current, demoSeedName]);
      if (rowCount !== 1) throw new Error("Evento demo não está registrado como propriedade do seed; preservado.");
    }
    return result;
  };
  const addComposite = async (table, values) => add(table, "composite", { organization_id: organizationId, ...values });

  const categories = new Map();
  const categoryRows = await client.query("SELECT key FROM platform.vehicle_categories ORDER BY key");
  for (const row of categoryRows.rows) categories.set(row.key, row.key);
  for (const key of ["car", "motorcycle", "other"]) if (!categories.has(key)) throw new Error("Categoria de veículo inexistente: " + key + ".");

  const brandDefinitions = [
    { key: "cars", name: "DEMO DATA — Fabricante de carros", category: "car", models: ["Aurora", "Horizonte", "Vento"] },
    { key: "motorcycles", name: "DEMO DATA — Fabricante de motos", category: "motorcycle", models: ["Trilha", "Urbana", "Estrada"] },
    { key: "other", name: "DEMO DATA — Fabricante utilitário", category: "other", models: ["Carga", "Serviço"] },
  ];
  const modelsByCategory = new Map();
  for (const brandDef of brandDefinitions) {
    const { row: brand } = await add("vehicle_brands", "brand-" + brandDef.key, {
      name: brandDef.name, normalized_name: brandDef.key + " demo data", active: true,
    });
    const modelIds = [];
    for (const modelName of brandDef.models) {
      const normalized = (brandDef.key + "-" + modelName).toLowerCase().replace(/[^a-z0-9]+/g, "-");
      const { row: model } = await add("vehicle_models", "model-" + normalized, {
        brand_id: brand.id, name: "DEMO — " + modelName, normalized_name: normalized, active: true,
      });
      await addComposite("vehicle_model_categories", { model_id: model.id, category_key: brandDef.category });
      modelIds.push({ id: model.id, brandId: brand.id, name: model.name, brandName: brand.name, category: brandDef.category });
    }
    modelsByCategory.set(brandDef.category, modelIds);
  }

  const vehicles = [];
  const definitions = [];
  for (let index = 0; index < 45; index++) {
    const category = index < 25 ? "car" : index < 40 ? "motorcycle" : "other";
    const modelList = modelsByCategory.get(category);
    const model = modelList[index % modelList.length];
    const isDraft = index < 5;
    const publishedIndex = index - 5;
    const commercialStatus = isDraft ? "available" : publishedIndex < 25 ? "available" : publishedIndex < 30 ? "reserved" : "sold";
    const manufactureYear = Number(referenceDate.slice(0, 4)) - 1 - (index % 8);
    const modelYear = manufactureYear + (index % 3 === 0 ? 1 : 0);
    const bodyType = category === "car" ? bodyTypes[index % bodyTypes.length] : null;
    const fuel = fuels[index % fuels.length];
    const vehicleId = deterministicId(demoSeedName, autoScope, organizationId, "vehicle", index);
    const slug = "demo-veiculo-ficticio-" + String(index + 1).padStart(3, "0");
    const stockCode = "DEMO" + String(index + 1).padStart(4, "0");
    const description = "DEMONSTRAÇÃO FICTÍCIA — veículo sintético " + String(index + 1).padStart(3, "0") + ". Não representa anúncio, unidade disponível ou oferta comercial real.";
    const { row: vehicle, created } = await add("vehicles", "vehicle-" + index, {
      id: vehicleId, stock_code: stockCode, slug, category_key: category, brand_id: model.brandId, model_id: model.id,
      version: "Versão demonstrativa", manufacture_year: manufactureYear, model_year: modelYear,
      mileage: (index * 7351) % 160000, price_cents: 4500000 + (index * 235000), color: colors[index % colors.length],
      fuel, transmission: transmissions[index % transmissions.length], engine: category === "motorcycle" ? "Monocilíndrico fictício" : "Motor demonstrativo",
      description, body_type: bodyType, doors: category === "car" ? (index % 5 === 0 ? 2 : 4) : null,
      displacement_cc: category === "motorcycle" ? 125 + (index % 8) * 75 : null,
      commercial_status: commercialStatus, publication_status: isDraft ? "draft" : "draft", featured: !isDraft && index % 7 === 0,
      cover_id: null, revision: 1, published_at: null, sold_at: commercialStatus === "sold" ? timestamp(dateOffset(referenceDate, -20 - (index % 60))) : null,
    });
    vehicles.push({ id: vehicle.id, index, category, model, manufactureYear, modelYear, bodyType, fuel, commercialStatus, isDraft, slug, description, price: Number(vehicle.price_cents) });
    definitions.push({ vehicleId, index, category, model, bodyType, label: model.name + " — " + (bodyType ?? (category === "motorcycle" ? "motocicleta" : "utilitário")), description, created, isDraft, commercialStatus, slug, stockCode });
  }

  const mediaCount = { vehicles: 0, variants: 0 };
  for (const definition of definitions) {
    const initialState = {
      status: definition.commercialStatus, publication: "draft", archived: false, revision: 1,
    };
    if (definition.isDraft) {
      await addHistoryEvent("vehicle-created-" + definition.vehicleId, {
        id: deterministicId(demoSeedName, autoScope, organizationId, "vehicle-event", definition.vehicleId, "created"),
        vehicle_id: definition.vehicleId, actor_id: actorId, event_type: "created", previous_state: null,
        new_state: initialState,
        created_at: timestamp(dateOffset(referenceDate, -90)),
      });
      continue;
    }
    const photoId = deterministicId(demoSeedName, autoScope, organizationId, "vehicle-photo", definition.vehicleId);
    const variants = await imageVariants(svgFor(definition.label, definition.category, definition.index), photoId, root);
    const main = variants.find(variant => variant.name === "main");
    const alt = "Ilustração sintética de demonstração; não representa este veículo — " + definition.label + ".";
    const source = "/public/automotive/vehicles/" + definition.vehicleId + "/photos/" + photoId + "/main?organization=" + organizationId;
    await add("vehicle_verified_covers", "verified-cover-" + definition.vehicleId, {
      vehicle_id: definition.vehicleId, id: photoId, src: source, alt, width: main.width, height: main.height,
    });
    await add("vehicle_photographs", "photograph-" + definition.vehicleId, {
      vehicle_id: definition.vehicleId, id: photoId, display_order: 0, uploaded_by: actorId,
    });
    for (const variant of variants) {
      await addComposite("vehicle_photo_variants", {
        vehicle_id: definition.vehicleId, photograph_id: photoId, variant: variant.name, storage_key: variant.key,
        width: variant.width, height: variant.height, byte_size: variant.data.length,
      });
    }
    if (definition.created) {
      await client.query(
        `UPDATE platform.vehicles SET cover_id=$3,publication_status='published',published_at=$4,revision=revision+1,updated_at=now()
          WHERE organization_id=$1 AND id=$2 AND publication_status='draft' AND cover_id IS NULL`,
        [organizationId, definition.vehicleId, photoId, timestamp(dateOffset(referenceDate, -30 - definition.index))]);
    } else {
      const check = await client.query("SELECT cover_id,publication_status FROM platform.vehicles WHERE organization_id=$1 AND id=$2", [organizationId, definition.vehicleId]);
      if (check.rows[0]?.cover_id !== photoId || check.rows[0]?.publication_status !== "published") throw new Error("Veículo demo existente com publicação/capa divergente; preservado.");
      const stored = await client.query("SELECT storage_key,byte_size FROM platform.vehicle_photo_variants WHERE organization_id=$1 AND vehicle_id=$2 AND photograph_id=$3 ORDER BY variant", [organizationId, definition.vehicleId, photoId]);
      if (stored.rows.length !== 3) throw new Error("Variantes de mídia demo incompletas para " + definition.vehicleId + ".");
      for (const storedVariant of stored.rows) {
        const data = await readFile(join(root, storedVariant.storage_key));
        if (data.length !== Number(storedVariant.byte_size)) throw new Error("Arquivo demo ausente ou com tamanho divergente: " + storedVariant.storage_key + ".");
      }
    }
    await addHistoryEvent("vehicle-created-" + definition.vehicleId, {
      id: deterministicId(demoSeedName, autoScope, organizationId, "vehicle-event", definition.vehicleId, "created"),
      vehicle_id: definition.vehicleId, actor_id: actorId, event_type: "created", previous_state: null,
      new_state: initialState,
      created_at: timestamp(dateOffset(referenceDate, -90)),
    });
    await addHistoryEvent("vehicle-published-" + definition.vehicleId, {
      id: deterministicId(demoSeedName, autoScope, organizationId, "vehicle-event", definition.vehicleId, "published"),
      vehicle_id: definition.vehicleId, actor_id: actorId, event_type: "published", previous_state: initialState,
      new_state: { ...initialState, publication: "published", revision: 2 },
      created_at: timestamp(dateOffset(referenceDate, -30 - definition.index)),
    });
    mediaCount.vehicles++;
    mediaCount.variants += variants.length;
  }

  for (let index = 0; index < 40; index++) {
    const vehicle = vehicles[(index * 7) % 40 + 5];
    const leadId = deterministicId(demoSeedName, autoScope, organizationId, "lead", index);
    const snapshot = {
      id: vehicle.id, slug: vehicle.slug, category: vehicle.category, brand: vehicle.model.brandName,
      model: vehicle.model.name, modelYear: vehicle.modelYear, priceCents: vehicle.price,
      demonstration: true,
    };
    const createdAt = timestamp(dateOffset(referenceDate, -35 + (index % 30)), "11:00:00");
    const { row: lead } = await add("automotive_leads", "lead-" + index, {
      id: leadId, vehicle_id: vehicle.id, vehicle_snapshot: snapshot,
      name: "DEMO — Pessoa Interessada " + String(index + 1).padStart(2, "0"),
      phone: "+5500" + String(600 + index).padStart(8, "0"),
      email: "lead-demo-" + String(index + 1).padStart(2, "0") + "@example.com",
      message: "Interesse fictício para teste local. Nenhuma mensagem foi enviada.",
      status: ["new", "in_progress", "completed", "archived"][index % 4],
      internal_observations: "DEMO — lead sintético; não contatar.",
      submission_key: deterministicId(demoSeedName, autoScope, "lead-submission", index), source: "vehicle", created_at: createdAt,
    });
    await add("automotive_lead_events", "lead-submitted-" + index, {
      id: deterministicId(demoSeedName, autoScope, organizationId, "lead-event", lead.id, "submitted"),
      lead_id: lead.id, actor_id: null, event_type: "submitted", previous_state: null,
      new_state: { demo: true, status: "new" }, created_at: createdAt,
    });
  }

  for (let index = 0; index < 20; index++) {
    const vehicle = vehicles[(index * 3) % 40 + 5];
    const leadId = deterministicId(demoSeedName, autoScope, organizationId, "lead", index);
    const appointmentId = deterministicId(demoSeedName, autoScope, organizationId, "visit", index);
    const status = ["requested", "confirmed", "completed", "no_show"][index % 4];
    const requestedAt = timestamp(dateOffset(referenceDate, 2 + index), "14:00:00");
    const confirmedAt = status === "confirmed" || status === "completed" ? timestamp(dateOffset(referenceDate, 1), "09:00:00") : null;
    const { row: appointment } = await add("visit_appointments", "appointment-" + index, {
      id: appointmentId, lead_id: leadId, vehicle_id: vehicle.id, upcoming_arrival_id: null,
      name: "DEMO — Visita Fictícia " + String(index + 1).padStart(2, "0"),
      phone: "+5500" + String(700 + index).padStart(8, "0"), email: "visita-demo-" + String(index + 1).padStart(2, "0") + "@example.com",
      purpose: ["vehicle", "negotiation", "trade_in", "other"][index % 4],
      observations: "DEMO — solicitação fictícia; horário não está reservado de verdade.",
      requested_at: requestedAt, confirmed_at: confirmedAt, status,
      internal_notes: "Registro local de demonstração.", submission_key: deterministicId(demoSeedName, autoScope, "visit-submission", index),
      created_by: actorId, updated_by: actorId, created_at: timestamp(dateOffset(referenceDate, -10 + index), "12:00:00"),
    });
    const eventType = status === "requested" ? "requested" : status;
    await add("visit_appointment_events", "appointment-event-" + index, {
      organization_id: organizationId, appointment_id: appointment.id, actor_id: actorId, event_type: eventType,
      previous_state: null, new_state: { demo: true, status }, created_at: timestamp(dateOffset(referenceDate, -10 + index), "12:00:00"),
    }, { organization_id: organizationId, appointment_id: appointment.id, event_type: eventType });
  }

  for (let index = 0; index < 8; index++) {
    const category = ["car", "motorcycle", "other"][index % 3];
    const model = modelsByCategory.get(category)[index % modelsByCategory.get(category).length];
    await add("upcoming_arrivals", "arrival-" + index, {
      id: deterministicId(demoSeedName, autoScope, organizationId, "arrival", index),
      title: "DEMO — Próxima chegada fictícia " + String(index + 1).padStart(2, "0"), category_id: category,
      brand_id: model.brandId, model_id: model.id, model_year: Number(referenceDate.slice(0, 4)) + (index % 2),
      mileage: 1000 + index * 1700,
      description: "DEMONSTRAÇÃO FICTÍCIA — previsão de chegada sem veículo real associado e sem compromisso comercial.",
      expected_on: dateOffset(referenceDate, 7 + index * 3), estimated_price: 25000 + index * 1750,
      featured: index < 2, published: true, archived: false, display_order: index,
      created_by: actorId, updated_by: actorId,
    });
  }

  for (let index = 0; index < 10; index++) {
    const videoId = deterministicId(demoSeedName, autoScope, organizationId, "testimonial-video", index);
    const { row: video } = await add("video_media", "testimonial-video-" + index, {
      id: videoId, source_type: "youtube", external_url: "https://example.com/demo-testimonial-" + String(index + 1).padStart(2, "0"),
      title: "DEMO — Referência de depoimento fictício " + String(index + 1).padStart(2, "0"),
      description: "Conteúdo totalmente sintético. Não há vídeo hospedado, pessoa real ou publicação autorizada.",
      transcript: null, poster_alt: null, source_key: null, video_key: null, poster_key: null, state: "ready",
      publication_authorized: false, published: false, duration_seconds: null, width: null, height: null,
      source_bytes: null, output_bytes: null, failure_message: null, created_by: actorId, updated_by: actorId,
      category: "testimonials", gallery_visible: false, homepage_visible: false, featured: false, display_order: index,
    });
    await add("automotive_testimonials", "testimonial-" + index, {
      video_id: video.id, title: "DEMO — Depoimento fictício " + String(index + 1).padStart(2, "0"),
      display_name: "Pessoa fictícia " + String(index + 1).padStart(2, "0"),
      description: "DEMO — conteúdo sem autorização de publicação; manter não publicado.",
      display_order: index, featured: false, publication_authorized: false, published: false,
      created_by: actorId, updated_by: actorId,
    });
  }

  const counts = await client.query(
    `SELECT publication_status,commercial_status,count(*)::int AS count
       FROM platform.vehicles WHERE organization_id=$1 AND stock_code LIKE 'DEMO%'
      GROUP BY publication_status,commercial_status ORDER BY publication_status,commercial_status`, [organizationId]);
  return {
    vehicles: 45,
    cars: 25,
    motorcycles: 15,
    otherVehicles: 5,
    publishedVehicles: 40,
    draftVehicles: 5,
    vehicleMedia: mediaCount,
    leads: 40,
    appointments: 20,
    upcomingArrivals: 8,
    testimonials: 10,
    statusBreakdown: counts.rows,
  };
}

function timestamp(date) {
  return date + "T09:00:00-03:00";
}
