import {
  BadRequestException, Body, Controller, Get, Header, Inject, NotFoundException, Param, PayloadTooLargeException,
  Patch, Post, Query, Req, ServiceUnavailableException, UseFilters,
} from "@nestjs/common";
import type { Multipart } from "@fastify/multipart";
import type { AuthRequest } from "../../../core/auth/auth-request.js";
import { galleryChange, uploadQuery, variantName } from "./contracts.js";
import { MAX_IMAGE_BYTES } from "../../../core/media/image-processing.js";
import { InventoryAccess } from "../inventory/access.js";
import { parse, publicOrg, uuid } from "../inventory/contracts.js";
import { InventoryErrors } from "../inventory/controller.js";
import { VehicleMediaRepository } from "./repository.js";
import { VehicleMedia } from "./service.js";

type MediaRequest = AuthRequest & {
  isMultipart(): boolean;
  parts(options: { limits: { files: number; fields: number; parts: number; fileSize: number } }): AsyncIterable<Multipart>;
};

@Controller("admin/automotive/:organizationId/vehicles/:id/photos")
@UseFilters(InventoryErrors)
export class AdminVehicleMediaController {
  private activeUploads = 0;
  private readonly maxActiveUploads = 2;

  constructor(
    @Inject(InventoryAccess) private readonly access: InventoryAccess,
    @Inject(VehicleMediaRepository) private readonly repository: VehicleMediaRepository,
    @Inject(VehicleMedia) private readonly media: VehicleMedia,
  ) {}

  @Get()
  @Header("Cache-Control", "no-store")
  async list(@Req() request: MediaRequest, @Param("organizationId") rawOrg: string, @Param("id") rawId: string) {
    const org = parse(uuid, rawOrg);
    await this.access.authorize(request, org, "automotive.vehicles.read");
    return this.repository.list(org, parse(uuid, rawId));
  }

  @Get(":photo/:variant")
  @Header("Cache-Control", "private, no-store")
  @Header("X-Content-Type-Options", "nosniff")
  async image(@Req() request: MediaRequest, @Param("organizationId") rawOrg: string,
    @Param("id") vehicle: string, @Param("photo") photo: string, @Param("variant") variant: string) {
    const org = parse(uuid, rawOrg);
    await this.access.authorize(request, org, "automotive.vehicles.read");
    return this.media.image(org, parse(uuid, vehicle), parse(uuid, photo), parse(variantName, variant), false);
  }

  @Patch()
  @Header("Cache-Control", "no-store")
  async change(@Req() request: MediaRequest, @Param("organizationId") rawOrg: string,
    @Param("id") rawId: string, @Body() body: unknown) {
    const org = parse(uuid, rawOrg);
    const actor = await this.access.authorize(request, org, "automotive.vehicles.update", true);
    const { revision, ...change } = parse(galleryChange, body);
    return this.media.change(org, parse(uuid, rawId), actor, revision, change);
  }

  @Post()
  @Header("Cache-Control", "no-store")
  async upload(@Req() request: MediaRequest, @Param("organizationId") rawOrg: string,
    @Param("id") rawId: string, @Query() rawQuery: unknown) {
    const org = parse(uuid, rawOrg);
    const actor = await this.access.authorize(request, org, "automotive.vehicles.update", true);
    const id = parse(uuid, rawId);
    const { revision, alt } = parse(uploadQuery, rawQuery);
    await this.repository.transaction((tx) => this.repository.lockVehicle(tx, org, id, revision));

    if (!request.isMultipart()) throw new BadRequestException("Envie uma foto por solicitação multipart.");
    if (this.activeUploads >= this.maxActiveUploads) {
      throw new ServiceUnavailableException("Envios de fotos ocupados. Tente novamente.");
    }
    this.activeUploads++;
    try {
      const image = await this.readPhoto(request);
      return await this.media.upload(org, id, actor, revision, alt ?? "Foto do veículo", image);
    } finally {
      this.activeUploads--;
    }
  }

  private async readPhoto(request: MediaRequest) {
    let image: Buffer | undefined;
    try {
      for await (const part of request.parts({ limits: { files: 1, fields: 0, parts: 2, fileSize: MAX_IMAGE_BYTES + 1 } })) {
        if (part.type !== "file" || part.fieldname !== "photo") {
          throw new BadRequestException("Envie o arquivo no campo foto (photo).");
        }
        image = await part.toBuffer();
        if (image.length > MAX_IMAGE_BYTES) throw new PayloadTooLargeException("A foto deve ter no máximo 12 MiB.");
      }
    } catch (error) {
      if (error instanceof PayloadTooLargeException || error instanceof BadRequestException) throw error;
      if (error && typeof error === "object" && "code" in error && error.code === "FST_REQ_FILE_TOO_LARGE") {
        throw new PayloadTooLargeException("A foto deve ter no máximo 12 MiB.");
      }
      throw new BadRequestException("Envio interrompido ou formulário de foto inválido.");
    }
    if (!image) throw new BadRequestException("Selecione uma foto para enviar.");
    return image;
  }
}

@Controller("public/automotive/vehicles/:id/photos")
@UseFilters(InventoryErrors)
export class PublicVehicleMediaController {
  constructor(
    @Inject(InventoryAccess) private readonly access: InventoryAccess,
    @Inject(VehicleMedia) private readonly media: VehicleMedia,
  ) {}

  @Get(":photo/:variant")
  @Header("Cache-Control", "no-store")
  @Header("X-Content-Type-Options", "nosniff")
  async image(@Query() query: unknown, @Param("id") vehicle: string, @Param("photo") photo: string,
    @Param("variant") variant: string) {
    const { organization } = parse(publicOrg, query);
    if (!(await this.access.publicOrganization(organization))) throw new NotFoundException("Foto não encontrada.");
    return this.media.image(organization, parse(uuid, vehicle), parse(uuid, photo), parse(variantName, variant), true);
  }
}
