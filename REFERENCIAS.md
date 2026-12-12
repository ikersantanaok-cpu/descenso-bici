# Referencias para el Flow v2 y el H12

Notas de texto para cuando toque el Flow v2 (rediseño del trail) y el H12 (personaje y bici). No se ha implementado nada con esto. Las imágenes se miraron en una carpeta temporal (`referencias/tmp/`, fuera de git) y se borraron al terminar cada tema; aquí solo quedan descripciones, proporciones, términos y la URL de cada fuente. Lo marcado con *(estimación)* sale de medir a ojo sobre una foto o de juntar fuentes que no coinciden del todo.

## 1. Bici de downhill (para modelarla en low-poly)

### Partes que se reconocen a simple vista
- **Horquilla de doble corona** (dual crown): la pieza más reconocible. Dos barras largas y gruesas (las de arriba, de otro color, brillantes) que suben por los dos lados del tubo de dirección y se unen con dos coronas, una debajo y otra por encima del tubo de dirección. La potencia va atornillada directamente sobre la corona de arriba (potencia directa, muy corta). Las botellas (la parte de abajo, más gruesa) llegan hasta el eje de la rueda. Recorrido típico: 200 mm. Una bici de enduro tiene una sola corona, por debajo del tubo de dirección; esa es la diferencia que hay que hacer visible.
- **Amortiguador trasero**: casi siempre de muelle (*coil*), un cilindro con un muelle helicoidal de color vivo (naranja, negro, amarillo) alrededor. Va dentro del triángulo delantero, bajo, casi tumbado o inclinado unos 30-45° *(estimación)*, entre el tubo inferior y la bieleta del basculante.
- **Basculante grande**: el triángulo trasero es una pieza robusta, en forma de caja o de triángulo con refuerzos, que pivota cerca del pedalier. Recorrido trasero de unos 200 mm.
- **Ruedas grandes y neumáticos gordos**: las bicis actuales llevan 29" o mixtas (29" delante y 27,5" detrás, *mullet*) *(conocimiento general)*; las de hace 10-15 años, 26" (como la de la foto). Neumáticos de 2,4" a 2,6" de ancho *(conocimiento general)*, con tacos grandes muy marcados. En low-poly: la rueda debe verse gorda, con el neumático ocupando un 8-10 % del diámetro *(estimación)*.
- **Frenos de disco** en las dos ruedas, con discos grandes (200-220 mm *(conocimiento general)*; en la foto, más o menos un tercio del diámetro de la rueda) y pinzas visibles.
- **Tubo superior muy inclinado** hacia atrás y **sillín muy bajo**, casi a la altura de la parte de arriba de la rueda trasera: en descenso no se usa el sillín para sentarse.
- **Manillar ancho y elevado** (*riser*, unos 780-800 mm *(conocimiento general)*), más ancho que los hombros del piloto, y potencia muy corta.
- **Pedales de plataforma** anchos y planos, un solo plato con guía de cadena y cambio trasero.
- Placa con dorsal en el manillar en carrera.

### Proporciones
- Batalla (distancia entre ejes): de unos 1.190 a 1.320 mm según talla en una bici actual (Commencal Supreme DH); en una de 2008-2010, 1.170-1.210 mm.
- En la foto de una Supreme DH de 2010 con ruedas de 26", la batalla mide unos 1,7 diámetros de rueda *(estimación)*. Con ruedas de 29" la proporción baja algo, a 1,6 diámetros más o menos *(estimación)*.
- Ángulo de dirección muy lanzado: 62-64° (una bici de carretera, unos 73°). La horquilla sale muy adelantada: la rueda delantera queda claramente por delante del manillar.
- Vainas (del pedalier al eje trasero) de unos 435-445 mm.
- Pedalier bajo, más o menos a la altura de los ejes o un poco por encima *(estimación por la foto)*.
- La horquilla, de la corona de arriba al eje, mide aproximadamente lo mismo que el diámetro de la rueda *(estimación)*.

### Ideas para el modelo low-poly
- Lo que hay que exagerar un poco para que se reconozca: las dos coronas de la horquilla, el muelle del amortiguador en un color que contraste, la gordura de los neumáticos y lo bajo y largo de la bici.
- Formas: tubos de 6-8 lados; neumático como un toro de pocos lados; disco como un cilindro plano; muelle con 4-6 vueltas visibles o como un cilindro con rayas de color.
- La suspensión visual del H12 se puede hacer moviendo solo la botella de la horquilla y el basculante: la horquilla se acorta a lo largo de su eje y el basculante gira sobre su pivote.

### Fuentes
- Foto lateral de una Commencal Supreme DH de 2010: https://commons.wikimedia.org/wiki/File:DownhillMountainBike_2010_Commencal_Supreme_DH_v2.jpg (vista en `referencias/tmp/` y borrada).
- Foto de carrera de descenso, piloto bajando una roca con bici de doble corona: https://commons.wikimedia.org/wiki/File:Mountain_bike_in_downhill_race.jpg (vista y borrada; también sirve para el tema 2).
- Bicicleta de descenso, características generales y geometría: https://en.wikipedia.org/wiki/Downhill_bike
- Geometría de la Commencal Supreme DH: https://www.commencal.com/en/tech-supreme-dh-v4.html
- Análisis de la Nukeproof Dissent 297 (63° de dirección, horquilla de 200 mm): https://www.bikeradar.com/reviews/bikes/mountain-bikes/full-suspension-mountain-bikes/nukeproof-dissent-297-rs-review

## 2. Postura y animación del piloto

### Postura base (rodando, "attack position")
- **De pie**, sin tocar el sillín, con los **pedales nivelados** (las bielas en horizontal) y el peso repartido por igual entre los dos pies. Talones un poco caídos, que anclan los pies a los pedales.
- **Rodillas y codos flexionados**, nunca rectos: hacen de muelle. En la postura de ataque (bajadas empinadas o rotas) los codos se doblan más y el pecho baja hacia el manillar.
- **Codos abiertos** hacia fuera, más o menos a la altura del manillar. Hay quien prefiere no exagerarlo; para el juego, un término medio.
- **Cadera** encima de los pedales o un poco por detrás; en bajadas muy empinadas, más atrás, sobre la rueda trasera.
- **Cabeza y mirada** arriba y adelante, por encima de la potencia, mirando hacia donde se va.
- Manillar más ancho que los hombros (en la foto de carrera, más o menos 1,3 veces *(estimación)*), así que las manos quedan claramente por fuera de los hombros.
- En la foto de carrera bajando una roca: piloto de pie, pedales nivelados, cadera atrás, rodillas abiertas y dobladas, codos abiertos y doblados, cabeza adelantada sobre la potencia. Casco integral con gafas, rodilleras, guantes y manga larga.

### Cuándo se pedalea
- En el arranque (puerta de salida), en los llanos, a la salida de las curvas para recuperar velocidad y antes de un salto si falta velocidad. Nunca en el aire, ni en bajadas rápidas o rotas, donde se va con los pedales nivelados. *(Conocimiento general; ninguna de las fuentes consultadas da una regla concreta.)*
- Para el H12: animar el pedaleo solo en tramos lentos o llanos (por ejemplo, por debajo de cierta velocidad o con poca pendiente) y en la salida; el resto del tiempo, pedales nivelados.

### Saltos: preparación, despegue, aire y aterrizaje
1. **Llegada:** postura base, pedales nivelados, mirando al labio.
2. **Compresión:** al llegar la rueda delantera a la cara del salto, el piloto se agacha y empuja la bici contra la rampa (rodillas y codos se doblan).
3. **Extensión ("pop"):** al llegar al labio estira piernas (sobre todo) y brazos. No hay que tirar del manillar hacia arriba: el salto hace el trabajo. Estirarse demasiado pronto deja corto.
4. **En el aire:** se deja que la bici suba y se nivele bajo el cuerpo; el piloto recoge un poco las piernas. Tirar de la bici hacia arriba deja al piloto encogido y mal colocado para aterrizar.
5. **Aterrizaje:** las dos ruedas a la vez, o la trasera un poco antes en aterrizajes planos, absorbiendo con brazos y piernas. El sillín bajo deja sitio para absorber.
- Encaja con lo que ya hace el juego: encogerse al despegar y estirarse unos 0,25 s antes de tocar suelo (`airTuckDepth`, `airExtendLead`). Lo que falta es la compresión antes del labio.

### Poses de los trucos
- **Whip:** en el aire, el piloto deja caer el peso hacia un lado y tira de la bici de lado, de forma que la rueda trasera se va hacia fuera y la bici queda tumbada y cruzada. Gira el manillar hacia un lado mientras inclina la bici y la trasera da la vuelta por el otro. El cuerpo y la mirada siguen hacia delante todo el rato; así se aterriza recto aunque la bici vaya cruzada. Al empezar, el peso va un poco atrás (sube la delantera) y luego pasa hacia delante. Se aprende en tables anchos.
- **Tabletop:** la bici se tumba de lado casi en horizontal, por encima del salto, mientras el cuerpo sigue más o menos vertical: el piloto lleva la bici hacia la cadera con los brazos, gira el manillar hacia el lado contrario y empuja el tubo superior hacia abajo con la rodilla de dentro. *(Descripción de conocimiento general y de la foto de freeride: la fuente sobre el tabletop no se pudo leer entera.)*
- **No-hander:** el piloto suelta las dos manos del manillar y abre los brazos hacia los lados o hacia arriba, sujetando la bici con las piernas: las rodillas aprietan el sillín o el tubo superior. Por eso las bicis de dirt jump suben el sillín hasta la rodilla para hacerlo; en una de descenso, con el sillín bajo, la bici se sujeta con los muslos y los pies. *(La guía detallada estaba de pago; esto es una estimación con lo que se pudo leer.)*

### Lo que se vio en las fotos
- Dirt jump (LoutetBikeJump): piloto en el aire encima del salto, de pie con rodillas dobladas, cuerpo por encima de la bici, codos doblados y bici casi nivelada con un poco de inclinación lateral (empezando a tumbarla). Los labios de dirt jump son muy empinados y altos, con forma de trapecio; mucho más bruscos que un table de bikepark.
- Freeride (Freeride-jump): un piloto en el aire con la bici tumbada de lado unos 30-40° *(estimación)* y el cuerpo vertical, piernas dobladas: es la idea del tabletop o el inicio de un whip. Otro piloto en la llegada, agachado, pedales nivelados, brazos doblados.

### Fuentes
- Foto de dirt jump: https://commons.wikimedia.org/wiki/File:LoutetBikeJump.jpg (vista y borrada).
- Foto de freeride: https://commons.wikimedia.org/wiki/File:Freeride-jump.jpg (vista y borrada).
- Foto de carrera de descenso (tema 1): https://commons.wikimedia.org/wiki/File:Mountain_bike_in_downhill_race.jpg
- Postura de ataque: https://www.bikeradar.com/advice/skills/mtb-attack-position/
- Técnicas básicas (pedales nivelados, peso repartido): https://www.rei.com/learn/expert-advice/mountain-biking-techniques.html
- Postura para bajar, sin extremos: https://flowmountainbike.com/features/three-steps-for-more-descending-stability/
- Cómo saltar (compresión, extensión, aterrizaje): https://www.bikeradar.com/advice/skills/how-to-jump-a-mountain-bike y https://www.rei.com/learn/expert-advice/mountain-biking-jumping.html
- Whip: https://www.bikeradar.com/features/how-to-whip-a-mountain-bike y https://www.redbull.com/mea-en/how-to-whip-mountain-bike-guide
- Tabletop, scrub y whip con estilo: https://www.evo.com/academy/bike/how-to-jump-with-style-tabletop-scrub-whip
- No-hander: https://www.mtb-mag.com/en/video-how-to-no-hander-any-bike/

## 3. Diseño de flow trails y saltos de bikepark

### Qué se encontró y qué no
Las guías públicas (IMBA, parques de EE. UU., Nueva Zelanda) explican principios, pero ninguna de las que se pudieron leer da una tabla de medidas para bermas, rollers o tables: varias dicen expresamente que las medidas de un salto dependen del público, del nivel, del terreno y del material, y que no conviene fijar unas generales. La página de Red Bull sobre construir saltos no se pudo leer (salió vacía) y no se insistió. Por eso las cifras de este apartado son las que ya ha medido el proyecto o estimaciones marcadas.

### Términos
- **Berma (berm):** curva peraltada que mete al piloto en la curva y lo saca más rápido de lo que entró. Mejor con la pared recta (lineal) que cóncava: vuelca menos.
- **Roller:** ondulación del camino que se rueda sin despegar; en serie, deja llevar la inercia por llanos y pequeñas subidas sin pedalear, bombeando.
- **Table (tabletop):** rampa de subida (labio), meseta plana y rampa de bajada (aterrizaje). Si te quedas corto caes en la meseta, no en un hueco: es el salto de aprendizaje.
- **Double / gap:** como el table pero sin meseta (con hueco). Más miedo y más castigo si te quedas corto.
- **Grade reversal:** cambio corto de pendiente (de bajar a subir un poco) con rollers o saltos; corta la velocidad sin frenar y es parte del ritmo.
- **Línea (line):** secuencia de elementos pensada para hacerse seguida a una velocidad.

### Qué hace que una pista sea divertida (principios de las fuentes)
- **No obligar a frenar fuerte** para luego tener que recuperar la velocidad: cada elemento deja al piloto a la velocidad que pide el siguiente.
- **Encadenar:** una curva lleva a la siguiente y cada bajada a la siguiente subida. El ritmo sale de la secuencia de bermas, rollers y saltos.
- **Transiciones suaves** entre tramos de distinto carácter: no pasar de golpe de un tramo abierto y rápido a uno cerrado y técnico.
- Pendiente justa, buena visibilidad de lo que viene y superficie lisa.
- **Saltos:** un labio largo y suave va bien a mucha velocidad; uno corto y empinado lanza más alto (más vertical, menos largo).
- **Progresión:** empezar con elementos fáciles y subir de nivel; dominar un elemento nuevo da sensación de logro inmediata. En una línea de saltos, del más pequeño al más grande.
- Crítica habitual: muchos flow trails se parecen todos y cambian el reto natural por un ritmo de fábrica. Para el Flow v2: variar radios, peraltes, tamaños de salto y la separación entre elementos, no repetir el mismo módulo.

### Cifras de referencia (del proyecto y estimaciones)
- Rollers: de unos 16 m de largo y 0,8 m de alto, en serie, para que a ~45 km/h no despeguen (medido en el H2). Tramo casi llano (3 %), donde el pump suma velocidad.
- Tables del Flow: velocidad de diseño de 13-13,5 m/s al pie del labio, huecos de ~8,5 m y labios de ~1,2 m; con 12 m/s y 8 m de hueco quedaban al límite (H4).
- Bermas del Flow: velocidad de diseño de 12-13 m/s, la de crucero; v² = g·R·tan(peralte). Radio mínimo 8 m (validador). Un peralte de 35-45° es una berma "marcada"; 20-25°, suave.
- Ángulos de labio: en un bikepark para todos, labios suaves de 15-30° *(estimación)*; los de dirt jump, mucho más empinados (en la foto, la cara del salto es muy vertical, del orden de 45° o más *(estimación)*). Los del Flow actual salen del generador a 18-21° (y 11° el del trail de prueba), según el validador.
- Densidad: para que "pasen cosas" sin agobiar, un elemento (curva, roller, salto) cada 2-4 s a velocidad de crucero *(estimación propia, sin fuente)*; a 12 m/s eso es uno cada 25-50 m. El Flow actual tiene tramos rectos bastante más largos: es una de las razones de que se sienta vacío.

### Lo que se vio en las fotos
- Curva de herradura (hairpin) de un circuito de descenso en ladera abierta (Glencoe, Escocia): curva de 180° construida, con la pared exterior levantada con tierra y piedras y la superficie de grava más clara que el terreno. Radio corto, de unos 3-5 m *(estimación)*: es una curva de bajar despacio, no de flow. El camino corta la ladera en diagonal y las piedras marcan los bordes.
- Pista de descenso en bosque (Bucknell Hill, Inglaterra): camino estrecho, de 1 m más o menos *(estimación)*, en la línea de máxima pendiente, con piedra suelta y raíces y vegetación alta a los lados. No es un flow trail; sirve como referencia para el trail técnico del H8.

### Ideas para el Flow v2 (sin decidir)
- Más curvas enlazadas en S con bermas de radios y peraltes distintos, alternando con rollers y tables, y rectas cortas.
- Más desnivel en general, con algún grade reversal para variar el ritmo sin frenar.
- Una o dos líneas de 2-3 tables seguidos de tamaño creciente, saltables con y sin Espacio, porque el 360° y los flips solo salen con Espacio.
- Mantener la dificultad: todo rodable limpio a la velocidad de diseño, como exige el validador.

### Fuentes
- Foto de la curva de herradura: https://commons.wikimedia.org/wiki/File:Downhill_mountain_bike_course_hairpin_bend_-_geograph.org.uk_-_7607331.jpg (vista y borrada).
- Foto de la pista de descenso en bosque: https://commons.wikimedia.org/wiki/File:Downhill_mountain_bike_track,_Bucknell_Hill_-_geograph.org.uk_-_7022751.jpg (vista y borrada).
- Elementos opcionales de pista (sin medidas generales para los saltos, transiciones suaves): https://www.seattle.gov/documents/departments/parksandrecreation/projects/cheasty/optional_trail_features.pdf
- Estándar de pistas adaptadas (bermas lineales, rollers graduales y en cascada): https://fpr.vermont.gov/sites/fpr/files/doc_library/KASA-Adaptive-MTB-Standard.pdf
- Glosario: table frente a double: https://nw-trail.org/?p=28271
- IMBA Canada, el flow en las pistas: https://imbacanada.com/trail-flow/
- IMBA Canada, curvas y giros: https://imbacanada.com/build-twists-and-turns/
- Saltos del Hardline (labio largo y suave para velocidad, empinado para altura): https://www.redbull.com/gb-en/how-to-build-mtb-trail-jumps (resumen del buscador; la página no se pudo leer).
- Ritmo y progresión: https://www.ambmag.com.au/guides/progressive-mountain-bike-trails/ y https://www.singletracks.com/mtb-trails/experienced-mountain-bikers-love-to-hate-on-flow-trails-but-im-stoked/
- Crítica de los flow trails: https://cascadiamtb.com/2026/05/11/opinion-flow-trails-pros-and-cons/
- Guías con medidas para mirar más adelante (no leídas): IMBA *Trail Solutions*, guía de Minnesota https://www.lrl.mn.gov/docs/2023/other/231037.pdf y guía de Nueva Zelanda https://sportnz.org.nz/media/3j3pmk0y/new-zealand-mountain-bike-trail-design-guidelines.pdf
