import {BadRequestException,Body,Patch,Controller,Get,Header,Inject,NotFoundException,Param,PayloadTooLargeException,Post,Query,Req,ServiceUnavailableException,UseFilters} from '@nestjs/common';import type {Multipart} from '@fastify/multipart';import {z} from 'zod';import {MAX_IMAGE_BYTES} from '../../../core/media/image-processing.js';import type {AuthRequest} from '../../../core/auth/auth-request.js';import {parse} from '../../automotive/inventory/contracts.js';import {SchoolAccess} from '../content/access.js';import {uuid} from '../content/contracts.js';import {SchoolErrors} from '../content/controller.js';import {StoreMedia} from './media.js';

const variant = z.enum(['main', 'medium', 'thumb']);
const query = z.strictObject({ alt: z.string().trim().min(1).max(240), sellableId: uuid.optional() });
type Upload=AuthRequest & {isMultipart():boolean;parts(options:{limits:{files:number;fields:number;parts:number;fileSize:number}}):AsyncIterable<Multipart>};

@Controller('admin/martial-arts/:organizationId/store')
@UseFilters(SchoolErrors)
export class AdminStoreMediaController {
  private active = 0;
  constructor(@Inject(SchoolAccess) private readonly access: SchoolAccess, @Inject(StoreMedia) private readonly media: StoreMedia) {}
  @Get('products/:productId/photos')
  @Header('Cache-Control', 'no-store, private')
  async list(@Req() request: AuthRequest, @Param('organizationId') raw: string, @Param('productId') product: string) {
    const org = parse(uuid, raw);
    await this.access.authorize(request, org, 'martial_arts.store.products.read');
    return this.media.list(org, parse(uuid, product));
  }

  @Patch('products/:productId/photos/:id')
  @Header('Cache-Control', 'no-store, private')
  async update(@Req() request: AuthRequest, @Param('organizationId') raw: string,
    @Param('productId') product: string, @Param('id') id: string, @Body() body: unknown) {
    const org = parse(uuid, raw);
    await this.access.authorize(request, org, 'martial_arts.store.products.manage', true);
    const input = parse(z.strictObject({
      alt: z.string().trim().min(1).max(240),
      displayOrder: z.number().int().min(0).max(1000000),
      revision: z.number().int().positive().max(2147483646),
      cover: z.boolean(),
      remove: z.boolean(),
    }), body);
    return this.media.update(org, parse(uuid, product), parse(uuid, id), input);
  }

 @Get('photos/:id/:variant') @Header('Cache-Control','no-store, private') @Header('X-Content-Type-Options','nosniff') async image(@Req() r:Upload,@Param('organizationId') raw:string,@Param('id') id:string,@Param('variant') v:string){const o=parse(uuid,raw);await this.access.authorize(r,o,'martial_arts.store.products.read');return this.media.image(o,parse(uuid,id),parse(variant,v),false);}
 @Post('products/:productId/photos') @Header('Cache-Control','no-store, private') async upload(@Req() r:Upload,@Param('productId') productId:string,@Param('organizationId') raw:string,@Query() q:unknown){const o=parse(uuid,raw),actor=await this.access.authorize(r,o,'martial_arts.store.products.manage',true),input=parse(query,q);if(!r.isMultipart())throw new BadRequestException('Envie uma imagem.');if(this.active>=2)throw new ServiceUnavailableException('Envios ocupados. Tente novamente.');this.active++;try{let image:Buffer|undefined;for await(const part of r.parts({limits:{files:1,fields:0,parts:2,fileSize:MAX_IMAGE_BYTES+1}})){if(part.type!=='file'||part.fieldname!=='photo')throw new BadRequestException('Envie o arquivo no campo photo.');image=await part.toBuffer();if(image.length>MAX_IMAGE_BYTES)throw new PayloadTooLargeException('Imagem acima de 12 MiB.');}if(!image)throw new BadRequestException('Selecione uma imagem.');return await this.media.upload(o,parse(uuid,productId),actor,input.alt,image,input.sellableId??null);}finally{this.active--;}}
}
@Controller('public/martial-arts/store/photos') @UseFilters(SchoolErrors) export class PublicStoreMediaController{
 constructor(@Inject(SchoolAccess) private readonly access:SchoolAccess,@Inject(StoreMedia) private readonly media:StoreMedia){}
 @Get(':id/:variant') @Header('Cache-Control','no-store') @Header('X-Content-Type-Options','nosniff') async image(@Query('organization') raw:string,@Param('id') id:string,@Param('variant') v:string){const o=parse(uuid,raw);if(!await this.access.isSchool(o))throw new NotFoundException('Imagem não encontrada.');return this.media.image(o,parse(uuid,id),parse(variant,v),true);}
}
