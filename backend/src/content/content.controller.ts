import { Controller, Get, Header, Param, Query } from '@nestjs/common';
import { ContentService } from './content.service.js';

@Controller()
export class ContentController {
  constructor(private readonly content: ContentService) {}
  @Get('site') getSite() { return this.content.getSite(); }
  @Get('facilities') getFacilities() { return this.content.getFacilities(); }
  @Get('clusters') @Header('Cache-Control','public, max-age=300')
  getClusters(@Query('category') category?: string, @Query('q') query?: string) { return this.content.getClusters(category,query); }
  @Get('clusters/:slug') getCluster(@Param('slug') slug: string) { return this.content.getCluster(slug); }
  @Get('clusters/:slug/units/:unit') getUnit(@Param('slug') slug: string,@Param('unit') unit: string) { return this.content.getUnit(slug,unit); }
  @Get('articles') getArticles(@Query('category') category?: string,@Query('q') query?: string) { return this.content.getArticles(category,query); }
  @Get('articles/:slug') getArticle(@Param('slug') slug: string) { return this.content.getArticle(slug); }
}
