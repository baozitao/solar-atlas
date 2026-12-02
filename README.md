# 太阳系 · Solar Atlas

这是一个给小朋友探索太空的交互图谱。你可以从城市上空出发，经过地球、太阳系和银河系，一直拉远到星系布满画面的宇宙远景。整个过程都可以暂停、拖动和连续缩放。

[下载全部教学截图](https://github.com/baozitao/solar-atlas/releases/latest/download/solar-atlas-classroom-images.zip) · [下载完整项目 ZIP](https://github.com/baozitao/solar-atlas/archive/refs/heads/main.zip) · [下载演示视频](https://raw.githubusercontent.com/baozitao/solar-atlas/main/public/video/solar-system.mp4)

## 从地球出发

| 观察什么 | 教学画面 |
| --- | --- |
| **昼夜、地轴和月球**。找一找地球的亮面朝向哪里，再看倾斜的地轴和旁边的月球。 | [![地球近景，展示昼夜线、地轴和月球](docs/images/07-earth-winter.jpg)](docs/images/07-earth-winter.jpg) |
| **地球公转**。太阳位于椭圆的一个焦点。远日点约 1.0167 AU，近日点约 0.9833 AU，相差约 3.4%。 | [![地球的椭圆公转轨道与远近日点](docs/images/06-earth-orbit.jpg)](docs/images/06-earth-orbit.jpg) |
| **北半球夏至**。与上面的冬至图比较，地轴保持朝向，两个半球的受光情况随公转交换。 | [![北半球夏至时地球的受光情况](docs/images/08-earth-summer.jpg)](docs/images/08-earth-summer.jpg) |
| **日食**。月球来到太阳和地球之间，月影投到地球的白昼一侧。 | [![日食时月球在日地之间](docs/images/09-solar-eclipse.jpg)](docs/images/09-solar-eclipse.jpg) |
| **月食**。月球经过地球的影子，有时会显出暗红色。 | [![月食时月球进入地球的影子](docs/images/10-lunar-eclipse.jpg)](docs/images/10-lunar-eclipse.jpg) |
| **城市近空**。观察北京的道路与街区，再试着一路拉远回到地球全景。 | [![北京上空的卫星影像，图内含 EOX 署名](docs/images/11-earth-beijing.jpg)](docs/images/11-earth-beijing.jpg) |

## 一直拉远

| 观察什么 | 教学画面 |
| --- | --- |
| **太阳系**。太阳周围有八颗行星。可以边播放边数一数。 | [![太阳系总览](docs/images/01-solar-system.jpg)](docs/images/01-solar-system.jpg) |
| **太阳系随行**。行星一边绕太阳转，一边与太阳共同前进。彩线标出它们走过的路径。 | [![太阳系随行，带彩色轨迹](docs/images/02-solar-travel.jpg)](docs/images/02-solar-travel.jpg) |
| **银河公转**。观察金色的太阳系、蓝色的内侧恒星和紫色的外侧气体云绕银心运动。比较三条轨道，看看谁先走完一圈。 | [![银河银盘中不同半径的三个公转轨道](docs/images/03-milky-way.jpg)](docs/images/03-milky-way.jpg) |
| **本星系群**。银河系和邻近的仙女座星系开始同框。 | [![本星系群中的银河系和仙女座星系](docs/images/04-local-group.jpg)](docs/images/04-local-group.jpg) |
| **宇宙远景**。金色标记指着银河系。镜头缓慢环绕，近处光点掠过远处光点。试着在右侧「天体索引」里找创生之柱、M81 和人马座 A*。 | [![宇宙远景中的星系网络与观测标注](docs/images/05-deep-universe.jpg)](docs/images/05-deep-universe.jpg) |

点击任意图片可打开原图。希望把图片一次保存下来的老师，可以使用页面开头的教学截图 ZIP。

## 在电脑上运行

安装并启动 Docker，在解压后的项目目录运行：

```sh
docker compose up --build -d
```

然后打开 [http://127.0.0.1:18138/](http://127.0.0.1:18138/)。

- 滚轮、双指捏合或底部标尺可以无级缩放。拖动查看不同方向。
- 近景中，行星的视直径达到屏幕短边约三分之二时停止自动自转，仍可拖动查看。拉远后，行星平滑恢复自转。
- 「随行」「银河公转」「地球现象」提供快速入口。拉远过银河全景也可在右侧点击「继续拉远到宇宙」。
- 空格暂停或播放，方向键旋转，加减键缩放，Home 返回总览。
- 默认快速演示。需要观察真实的周期比例时，点击右上角切换到「1× 真实周期」。

太阳系的天体尺寸、间距和初始位置经过可视化调整。地球轨道保留实际偏心率。日月食为示意演示。最远取景尺度约 119 亿光年。背景光点由程序生成。宇宙远景里分散排列的彩色小标签属于教学索引，位置和尺度为示意。例如，创生之柱位于银河系内部。带距离说明的主要星系和观测标记采用观测资料的近似距离，方向经过示意处理。

开发检查可运行 `node --test`。浏览器端使用 Three.js，Docker 构建产物由 Nginx 提供。

## 复用和注明出处

- **代码**按照 [MIT 许可证](LICENSE) 发布。复制或分发代码时保留版权和许可证说明。
- **本项目原创教学文字与截图的原创呈现部分**采用 [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)。欢迎放进课件、讲义或其他教学资源。复用时请注明出处、链接许可证并说明有无改动。
- **第三方素材**保留原授权和署名。使用带地表影像的截图，请保留图中的 EOX 署名。转用行星或星空纹理时，请保留 Solar System Scope / INOVE 署名。

署名示例：

> 画面来源：[太阳系 · Solar Atlas](https://github.com/baozitao/solar-atlas)，CC BY 4.0。改动：裁切。

### 素材与科学资料

- 行星、太阳、月球、土星环和近景星空纹理由 [Solar System Scope / INOVE](https://extension.solarsystemscope.com/textures/) 提供，采用 CC BY 4.0。本项目重新编码并将纹理用于 3D 渲染。
- 城市影像采用 [EOxCloudless 2016](https://cloudless.eox.at/license-non-commercial) 的 CC BY 4.0 马赛克，图片已裁切、投影及重新编码用于网页场景。署名：EOxCloudless https://cloudless.eox.at by EOX IT Services GmbH (Contains modified Copernicus Sentinel data 2016 & 2017)。
- 数据参考 [NASA 地球参数](https://nssdc.gsfc.nasa.gov/planetary/factsheet/earthfact.html)、[NASA 四季资料](https://science.nasa.gov/helio-and-you-seasons-on-earth-mars-and-beyond/)、[NASA 日月食资料](https://science.nasa.gov/moon/eclipses/)、[JPL 行星参数](https://ssd.jpl.nasa.gov/planets/phys_par.html) 和 [NASA 仙女座星系资料](https://science.nasa.gov/mission/hubble/science/explore-the-night-sky/hubble-messier-catalog/messier-31/)。
- 星系和观测发现参考 NASA 的 [M51](https://science.nasa.gov/mission/hubble/science/explore-the-night-sky/hubble-messier-catalog/messier-51/)、[M87 黑洞](https://science.nasa.gov/resource/first-image-of-a-black-hole/)、[斯蒂芬五重星系](https://science.nasa.gov/asset/hubble/stephans-quintet-5/)、[3C 273](https://science.nasa.gov/missions/hubble/nasas-hubble-gets-the-best-image-of-bright-quasar-3c-273/)、[子弹星系团](https://science.nasa.gov/dark-matter/)、[韦布首张深场](https://science.nasa.gov/asset/webb/webbs-first-deep-field-unveiled-nircam-image/) 和 [El Gordo 星系团](https://science.nasa.gov/missions/webb/webb-spotlights-gravitational-arcs-in-el-gordo-galaxy-cluster/)。
- 天体索引参考 NASA 的[梅西耶星表](https://science.nasa.gov/mission/hubble/science/explore-the-night-sky/hubble-messier-catalog/)、[哈勃图像档案](https://science.nasa.gov/mission/hubble/multimedia/hubble-images/)、[黑洞资料](https://science.nasa.gov/universe/black-holes/)、[黑洞野外指南](https://science.nasa.gov/wp-content/uploads/2023/09/black_hole_field_guide_booklet.pdf)和[创生之柱观测](https://science.nasa.gov/asset/hubble/eagle-nebula-pillars-of-creation/)。
- 银盘运动参考 [NASA 太阳系资料](https://science.nasa.gov/learn/basics-of-space-flight/chapter1-1/)和 [JPL 对旋臂中恒星与气体运动的观测](https://www.jpl.nasa.gov/images/pia24576-a-break-in-the-milky-ways-sagittarius-arm/)。银盘粒子采用示意性圆轨道，旋臂图案采用单独的演示速度。
