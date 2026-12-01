import {
  ArgumentsHost, BadRequestException, Body, Catch, Controller, Delete, Get, Header, HttpCode,
  HttpException, Inject, NotFoundException, Param, PayloadTooLargeException, Patch, Post, Put, StreamableFile,
  Query, Req, Res, UseFilters,
} from "@nestjs/common";
import type { Multipart } from "@fastify/multipart";
import type { AuthRequest } from "../auth/auth-request.js";
import { MAX_IMAGE_BYTES } from "../media/image-processing.js";
import { InventoryAccess } from "../../modules/automotive/inventory/access.js";
import { SchoolAccess } from "../../modules/martial-arts/content/access.js";
import { SchoolContent } from "../../modules/martial-arts/content/service.js";
import { parse, publicOrg, uuid } from "../../modules/automotive/inventory/contracts.js";
import { videoBusiness, videoId, videoMetadata, VIDEO_MAX_BYTES, VideoLibrary, VideoRangeException, type VideoBusiness } from "./video.service.js";
import type { Readable } from "node:stream";
import { z } from "zod";

type VideoRequest = AuthRequest & {
  isMultipart(): boolean;
  parts(options: { limits: { files: number; fields: number; parts: number; fileSize: number } }): AsyncIterable<Multipart>;
  headers: AuthRequest["headers"] & { range?: string };
};
type VideoReply = { status(code: number): VideoReply; header(name: string, value: string): VideoReply };
const uploadQuery = z.strictObject({
  title: z.string().trim().min(1).max(160), description: z.string().trim().max(2000).optional().default(""),
  transcript: z.string().trim().max(10000).optional().default(""), authorized: z.enum(["true", "false"]).optional().default("false"),
});
const externalInput = z.strictObject({
  url: z.string().url().max(2048), title: z.string().trim().min(1).max(160),
  description: z.string().trim().max(2000).nullable().default(null), transcript: z.string().trim().max(10000).nullable().default(null),
});
const replaceQuery = uploadQuery.extend({ revision: z.coerce.number().int().positive() });
const updateInput = z.strictObject({
  revision: z.number().int().positive(), title: z.string().trim().min(1).max(160).optional(),
  description: z.string().trim().max(2000).nullable().optional(), transcript: z.string().trim().max(10000).nullable().optional(),
  category: z.enum(["testimonials","vehicles","upcoming_arrivals","krav_maga_bukan","shen_zhen_tao","events","institutional"]).optional(),
  galleryVisible: z.boolean().optional(), homepageVisible: z.boolean().optional(), featured: z.boolean().optional(),
  displayOrder: z.number().int().min(0).max(10000).optional(),
});
const publicVideoQuery = z.strictObject({ placement: z.enum(["gallery","homepage"]).optional(), category: z.string().max(40).optional() });
const publishInput = z.strictObject({ revision: z.number().int().positive(), published: z.boolean(), authorized: z.boolean().optional().default(false) });
const revisionInput = z.strictObject({ revision: z.number().int().positive() });
const removeVideoQuery = z.strictObject({ revision: z.coerce.number().int().positive() });
const posterQuery = z.strictObject({ revision: z.coerce.number().int().positive(), alt: z.string().trim().min(1).max(250) });
const vehicleVideoOrder = z.strictObject({ videoIds: z.array(videoId).min(1).max(10) });
const testimonialCreate = z.strictObject({ videoId, title: z.string().trim().min(1).max(160),
  displayName: z.string().trim().min(1).max(120).nullable().default(null), description: z.string().trim().max(2000).nullable().default(null) });
const testimonialChange = testimonialCreate.partial().extend({ revision: z.number().int().positive(), published: z.boolean().optional(),
  authorized: z.boolean().optional(), featured: z.boolean().optional() });
const testimonialOrder = z.strictObject({ ids: z.array(videoId).max(200) });
const removeTestimonialQuery = z.strictObject({ revision: z.coerce.number().int().positive() });

@Catch()
class VideoErrors {
  catch(error: unknown, host: ArgumentsHost) {
    const reply = host.switchToHttp().getResponse<VideoReply>();
    const status = error instanceof HttpException ? error.getStatus() : 503;
    if (error instanceof VideoRangeException) reply.header("Content-Range", `bytes */${error.size}`);
    const payload = error instanceof HttpException ? error.getResponse() : undefined;
    const message = typeof payload === "string" ? payload : payload && typeof payload === "object" && "message" in payload && typeof payload.message === "string"
      ? payload.message : "Vídeo indisponível no momento.";
    reply.header("Cache-Control", "no-store").status(status).header("Content-Type", "application/json; charset=utf-8");
    // Nest's Fastify adapter serializes object bodies when the route hasn't predeclared a binary content type.
    host.switchToHttp().getResponse<{ send(body: unknown): void }>().send({ erro: status >= 500 ? "Vídeo indisponível no momento." : message });
  }
}

@Controller()
@UseFilters(VideoErrors)
export class VideoController {
  private activeUploads = 0;
  private readonly uploadLimit = 1;

  constructor(@Inject(InventoryAccess) private readonly automotive: InventoryAccess,
    @Inject(SchoolAccess) private readonly martialArts: SchoolAccess,
    @Inject(SchoolContent) private readonly schoolContent: SchoolContent,
    @Inject(VideoLibrary) private readonly videos: VideoLibrary) {}

  private business(raw: string): VideoBusiness { return parse(videoBusiness, raw); }
  private async canRead(req: AuthRequest, business: VideoBusiness, org: string) {
    if (business === "automotive") return this.automotive.authorizeEither(req, org, ["automotive.videos.read", "automotive.videos.manage"]);
    return this.martialArts.authorizeEither(req, org, ["martial_arts.content.read", "martial_arts.content.manage"]);
  }
  private async canManage(req: AuthRequest, business: VideoBusiness, org: string) {
    if (business === "automotive") return this.automotive.authorize(req, org, "automotive.videos.manage", true);
    return this.martialArts.authorize(req, org, "martial_arts.content.manage", true);
  }
  private async canReadTestimonials(req: AuthRequest, org: string) {
    return this.automotive.authorizeEither(req, org, ["automotive.testimonials.read", "automotive.testimonials.manage"]);
  }
  private async canManageTestimonials(req: AuthRequest, org: string) {
    return this.automotive.authorize(req, org, "automotive.testimonials.manage", true);
  }
  private async isPublicBusiness(business: VideoBusiness, org: string) {
    if (business === "automotive") return this.automotive.publicOrganization(org);
    return (await this.martialArts.isSchool(org)) && Boolean((await this.schoolContent.settings(org))?.published);
  }

  @Get("admin/automotive/:organizationId/vehicles/:vehicleId/videos")
  @Header("Cache-Control", "no-store, private")
  async vehicleVideoList(@Req() req: AuthRequest, @Param("organizationId") rawOrg: string, @Param("vehicleId") rawVehicle: string) {
    const org = parse(uuid, rawOrg); await this.automotive.authorizeEither(req, org, ["automotive.videos.read", "automotive.videos.manage"]);
    return { items: await this.videos.vehicleVideos(org, parse(uuid, rawVehicle)) };
  }

  @Post("admin/automotive/:organizationId/vehicles/:vehicleId/videos/:videoId")
  @Header("Cache-Control", "no-store, private")
  async attachVehicleVideo(@Req() req: AuthRequest, @Param("organizationId") rawOrg: string,
    @Param("vehicleId") rawVehicle: string, @Param("videoId") rawVideo: string) {
    const org = parse(uuid, rawOrg), actor = await this.automotive.authorize(req, org, "automotive.videos.manage", true);
    return { items: await this.videos.attachVehicleVideo(org, parse(uuid, rawVehicle), parse(videoId, rawVideo), actor) };
  }

  @Put("admin/automotive/:organizationId/vehicles/:vehicleId/videos/order")
  @Header("Cache-Control", "no-store, private")
  async reorderVehicleVideos(@Req() req: AuthRequest, @Param("organizationId") rawOrg: string,
    @Param("vehicleId") rawVehicle: string, @Body() raw: unknown) {
    const org = parse(uuid, rawOrg), actor = await this.automotive.authorize(req, org, "automotive.videos.manage", true);
    return { items: await this.videos.reorderVehicleVideos(org, parse(uuid, rawVehicle), actor, parse(vehicleVideoOrder, raw).videoIds) };
  }

  @Delete("admin/automotive/:organizationId/vehicles/:vehicleId/videos/:videoId")
  @Header("Cache-Control", "no-store, private")
  async detachVehicleVideo(@Req() req: AuthRequest, @Param("organizationId") rawOrg: string,
    @Param("vehicleId") rawVehicle: string, @Param("videoId") rawVideo: string) {
    const org = parse(uuid, rawOrg), actor = await this.automotive.authorize(req, org, "automotive.videos.manage", true);
    return { items: await this.videos.detachVehicleVideo(org, parse(uuid, rawVehicle), parse(videoId, rawVideo), actor) };
  }

  @Get("admin/automotive/:organizationId/testimonials")
  @Header("Cache-Control", "no-store, private")
  async testimonialList(@Req() req: AuthRequest, @Param("organizationId") rawOrg: string) {
    const org = parse(uuid, rawOrg); await this.canReadTestimonials(req, org);
    return { items: await this.videos.testimonials(org) };
  }

  @Post("admin/automotive/:organizationId/testimonials")
  @Header("Cache-Control", "no-store, private")
  @HttpCode(201)
  async testimonialCreate(@Req() req: AuthRequest, @Param("organizationId") rawOrg: string, @Body() raw: unknown) {
    const org = parse(uuid, rawOrg), actor = await this.canManageTestimonials(req, org), input = parse(testimonialCreate, raw);
    return this.videos.createTestimonial(org, actor, input);
  }

  @Patch("admin/automotive/:organizationId/testimonials/:id")
  @Header("Cache-Control", "no-store, private")
  async testimonialUpdate(@Req() req: AuthRequest, @Param("organizationId") rawOrg: string, @Param("id") rawId: string, @Body() raw: unknown) {
    const org = parse(uuid, rawOrg), actor = await this.canManageTestimonials(req, org), id = parse(uuid, rawId);
    return this.videos.changeTestimonial(org, id, actor, parse(testimonialChange, raw));
  }

  @Put("admin/automotive/:organizationId/testimonials/order")
  @Header("Cache-Control", "no-store, private")
  async testimonialOrder(@Req() req: AuthRequest, @Param("organizationId") rawOrg: string, @Body() raw: unknown) {
    const org = parse(uuid, rawOrg), actor = await this.canManageTestimonials(req, org);
    return { items: await this.videos.reorderTestimonials(org, actor, parse(testimonialOrder, raw).ids) };
  }

  @Delete("admin/automotive/:organizationId/testimonials/:id")
  @Header("Cache-Control", "no-store, private")
  async testimonialRemove(@Req() req: AuthRequest, @Param("organizationId") rawOrg: string, @Param("id") rawId: string, @Query() raw: unknown) {
    const org = parse(uuid, rawOrg); await this.canManageTestimonials(req, org);
    return this.videos.removeTestimonial(org, parse(uuid, rawId), parse(removeTestimonialQuery, raw).revision);
  }

  @Get("public/automotive/:organizationId/testimonials")
  @Header("Cache-Control", "no-store")
  async publicTestimonials(@Param("organizationId") rawOrg: string) {
    const org = parse(publicOrg, { organization: rawOrg }).organization;
    if (!await this.automotive.publicOrganization(org)) return { items: [] };
    return { items: await this.videos.testimonials(org, true) };
  }

  @Get("admin/:business/:organizationId/videos")
  @Header("Cache-Control", "no-store, private")
  async list(@Req() req: AuthRequest, @Param("business") rawBusiness: string, @Param("organizationId") rawOrg: string) {
    const business = this.business(rawBusiness), org = parse(uuid, rawOrg);
    await this.canRead(req, business, org);
    return { items: await this.videos.list(business, org) };
  }

  @Post("admin/:business/:organizationId/videos/external")
  @Header("Cache-Control", "no-store, private")
  @HttpCode(201)
  async external(@Req() req: AuthRequest, @Param("business") rawBusiness: string, @Param("organizationId") rawOrg: string, @Body() raw: unknown) {
    const business = this.business(rawBusiness), org = parse(uuid, rawOrg), actor = await this.canManage(req, business, org);
    const input = parse(externalInput, raw);
    return this.videos.createExternal(business, org, actor, input.url, {
      title: input.title, description: input.description, transcript: input.transcript,
    });
  }

  @Post("admin/:business/:organizationId/videos/upload")
  @Header("Cache-Control", "no-store, private")
  @HttpCode(201)
  async upload(@Req() req: VideoRequest, @Param("business") rawBusiness: string, @Param("organizationId") rawOrg: string, @Query() rawQuery: unknown) {
    const business = this.business(rawBusiness), org = parse(uuid, rawOrg), actor = await this.canManage(req, business, org);
    const input = parse(uploadQuery, rawQuery);
    return this.uploadFile(req, business, org, actor, { title: input.title, description: input.description, transcript: input.transcript }, input.authorized === "true");
  }

  @Post("admin/:business/:organizationId/videos/:id/replace")
  @Header("Cache-Control", "no-store, private")
  async replace(@Req() req: VideoRequest, @Param("business") rawBusiness: string, @Param("organizationId") rawOrg: string,
    @Param("id") rawId: string, @Query() rawQuery: unknown) {
    const business = this.business(rawBusiness), org = parse(uuid, rawOrg), actor = await this.canManage(req, business, org);
    const { revision, ...input } = parse(replaceQuery, rawQuery);
    return this.uploadFile(req, business, org, actor, { title: input.title, description: input.description, transcript: input.transcript },
      input.authorized === "true", parse(videoId, rawId), revision);
  }

  private async uploadFile(req: VideoRequest, business: VideoBusiness, org: string, actor: string,
    metadata: z.infer<typeof videoMetadata>, authorized: boolean, replaceId?: string, revision?: number) {
    if (!req.isMultipart()) throw new BadRequestException("Envie um arquivo de vídeo no formato MP4.");
    if (this.activeUploads >= this.uploadLimit) throw new HttpException("Envio de vídeo ocupado; tente novamente.", 503);
    this.activeUploads++;
    try {
      let result: unknown;
      for await (const part of req.parts({ limits: { files: 1, fields: 0, parts: 1, fileSize: VIDEO_MAX_BYTES + 1 } })) {
        if (part.type !== "file" || part.fieldname !== "video") throw new BadRequestException("O arquivo precisa usar o campo video.");
        if (part.filename && part.filename.length > 255) throw new BadRequestException("Nome do arquivo inválido.");
        result = replaceId
          ? await this.videos.upload(business, org, actor, part.file as Readable, metadata, authorized, replaceId, revision)
          : await this.videos.upload(business, org, actor, part.file as Readable, metadata, authorized);
        if (part.file.truncated) throw new PayloadTooLargeException("O vídeo deve ter até 250 MiB.");
      }
      if (!result) throw new BadRequestException("Selecione um arquivo MP4.");
      return result;
    } catch (error) {
      const code = error && typeof error === "object" && "code" in error ? error.code : undefined;
      if (code === "FST_REQ_FILE_TOO_LARGE" || code === "FILE_TOO_LARGE") throw new PayloadTooLargeException("O vídeo deve ter até 250 MiB.");
      throw error;
    } finally { this.activeUploads--; }
  }

  @Patch("admin/:business/:organizationId/videos/:id")
  @Header("Cache-Control", "no-store, private")
  async update(@Req() req: AuthRequest, @Param("business") rawBusiness: string, @Param("organizationId") rawOrg: string,
    @Param("id") rawId: string, @Body() raw: unknown) {
    const business = this.business(rawBusiness), org = parse(uuid, rawOrg), id = parse(videoId, rawId);
    const actor = await this.canManage(req, business, org);
      const input = parse(updateInput, raw), { revision, ...metadata } = input;
    return this.videos.update(business, org, id, actor, revision, metadata);
  }

  @Post("admin/:business/:organizationId/videos/:id/publication")
  @Header("Cache-Control", "no-store, private")
  async publish(@Req() req: AuthRequest, @Param("business") rawBusiness: string, @Param("organizationId") rawOrg: string,
    @Param("id") rawId: string, @Body() raw: unknown) {
    const business = this.business(rawBusiness), org = parse(uuid, rawOrg), id = parse(videoId, rawId);
    const actor = await this.canManage(req, business, org), input = parse(publishInput, raw);
    return this.videos.publish(business, org, id, actor, input.revision, input.published, input.authorized);
  }

  @Post("admin/:business/:organizationId/videos/:id/retry")
  @Header("Cache-Control", "no-store, private")
  async retry(@Req() req: AuthRequest, @Param("business") rawBusiness: string, @Param("organizationId") rawOrg: string,
    @Param("id") rawId: string, @Body() raw: unknown) {
    const business = this.business(rawBusiness), org = parse(uuid, rawOrg), id = parse(videoId, rawId);
    const actor = await this.canManage(req, business, org), { revision } = parse(revisionInput, raw);
    return this.videos.retry(business, org, id, actor, revision);
  }

  @Delete("admin/:business/:organizationId/videos/:id")
  @Header("Cache-Control", "no-store, private")
  async remove(@Req() req: AuthRequest, @Param("business") rawBusiness: string, @Param("organizationId") rawOrg: string,
    @Param("id") rawId: string, @Query() raw: unknown) {
    const business = this.business(rawBusiness), org = parse(uuid, rawOrg), id = parse(videoId, rawId);
    const actor = await this.canManage(req, business, org), { revision } = parse(removeVideoQuery, raw);
    return this.videos.remove(business, org, id, actor, revision);
  }

  @Post("admin/:business/:organizationId/videos/:id/poster")
  @Header("Cache-Control", "no-store, private")
  async posterUpload(@Req() req: VideoRequest, @Param("business") rawBusiness: string, @Param("organizationId") rawOrg: string,
    @Param("id") rawId: string, @Query() rawQuery: unknown) {
    const business = this.business(rawBusiness), org = parse(uuid, rawOrg), id = parse(videoId, rawId);
    const actor = await this.canManage(req, business, org), input = parse(posterQuery, rawQuery);
    if (!req.isMultipart()) throw new BadRequestException("Selecione uma imagem de capa.");
    let bytes: Buffer | undefined;
    for await (const part of req.parts({ limits: { files: 1, fields: 0, parts: 1, fileSize: MAX_IMAGE_BYTES + 1 } })) {
      if (part.type !== "file" || part.fieldname !== "poster") throw new BadRequestException("A imagem precisa usar o campo poster.");
      bytes = await part.toBuffer();
      if (part.file.truncated || bytes.length > MAX_IMAGE_BYTES) throw new PayloadTooLargeException("A capa deve ter até 12 MiB.");
    }
    if (!bytes) throw new BadRequestException("Selecione uma imagem de capa.");
    return this.videos.setPoster(business, org, id, actor, input.revision, input.alt, bytes);
  }

  @Get("admin/:business/:organizationId/videos/:id/poster")
  @Header("Cache-Control", "no-store, private")
  async privatePoster(@Req() req: AuthRequest, @Param("business") rawBusiness: string, @Param("organizationId") rawOrg: string,
    @Param("id") rawId: string) {
    const business = this.business(rawBusiness), org = parse(uuid, rawOrg), id = parse(videoId, rawId);
    await this.canRead(req, business, org);
    return this.videos.poster(business, org, id);
  }

  @Get("admin/:business/:organizationId/videos/:id/playback")
  @Header("Cache-Control", "private, no-store")
  async privatePlayback(@Req() req: VideoRequest, @Res({ passthrough: true }) reply: VideoReply,
    @Param("business") rawBusiness: string, @Param("organizationId") rawOrg: string, @Param("id") rawId: string) {
    const business = this.business(rawBusiness), org = parse(uuid, rawOrg), id = parse(videoId, rawId);
    await this.canRead(req, business, org);
    return this.stream(reply, await this.videos.playback(business, org, id, req.headers.range));
  }

  @Get("public/:business/:organizationId/videos")
  @Header("Cache-Control", "no-store")
  async publicList(@Param("business") rawBusiness: string, @Param("organizationId") rawOrg: string, @Query() rawQuery: unknown) {
    const business = this.business(rawBusiness), org = parse(publicOrg, { organization: rawOrg }).organization;
    if (!await this.isPublicBusiness(business, org)) return { items: [] };
    const query = parse(publicVideoQuery, rawQuery);
    const allowed = business === "automotive" ? ["testimonials","vehicles","upcoming_arrivals","institutional"] :
      ["testimonials","krav_maga_bukan","shen_zhen_tao","events","institutional"];
    if (query.category && !allowed.includes(query.category)) throw new BadRequestException("Categoria inválida para este módulo.");
    return { items: await this.videos.list(business, org, true, { placement: query.placement ?? "gallery", category: query.category }) };
  }

  @Get("public/:business/:organizationId/videos/:id/poster")
  @Header("Cache-Control", "no-store")
  async publicPoster(@Param("business") rawBusiness: string, @Param("organizationId") rawOrg: string, @Param("id") rawId: string) {
    const business = this.business(rawBusiness), org = parse(publicOrg, { organization: rawOrg }).organization, id = parse(videoId, rawId);
    if (!await this.isPublicBusiness(business, org)) throw new NotFoundException("Vídeo não encontrado.");
    return this.videos.poster(business, org, id, true);
  }

  @Get("public/:business/:organizationId/videos/:id/playback")
  @Header("Cache-Control", "no-store")
  async publicPlayback(@Req() req: VideoRequest, @Res({ passthrough: true }) reply: VideoReply,
    @Param("business") rawBusiness: string, @Param("organizationId") rawOrg: string, @Param("id") rawId: string) {
    const business = this.business(rawBusiness), org = parse(publicOrg, { organization: rawOrg }).organization, id = parse(videoId, rawId);
    if (!await this.isPublicBusiness(business, org)) throw new NotFoundException("Vídeo não encontrado.");
    return this.stream(reply, await this.videos.playback(business, org, id, req.headers.range, true));
  }

  private stream(reply: VideoReply, result: Awaited<ReturnType<VideoLibrary["playback"]>>) {
    for (const [key, value] of Object.entries(result.headers)) reply.header(key, value);
    reply.status(result.status);
    return new StreamableFile(result.stream, { type: "video/mp4", length: result.size });
  }
}
