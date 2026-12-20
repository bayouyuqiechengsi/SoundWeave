function safeFileName(value: string): string {
  return value.trim().replace(/[^a-zA-Z0-9\u4e00-\u9fff_-]+/g, '-').replace(/^-+|-+$/g, '') || 'SoundWeave'
}

function relativeRect(node: Element, root: DOMRect): DOMRect {
  const rect = node.getBoundingClientRect()
  return new DOMRect(rect.left - root.left, rect.top - root.top, rect.width, rect.height)
}

function drawSceneCanvases(context: CanvasRenderingContext2D, element: HTMLElement, rootRect: DOMRect): void {
  for (const source of element.querySelectorAll('canvas')) {
    const style = window.getComputedStyle(source)
    const rect = relativeRect(source, rootRect)
    if (style.display === 'none' || style.visibility === 'hidden' || Number(style.opacity) === 0) continue
    if (rect.width <= 0 || rect.height <= 0 || source.width <= 0 || source.height <= 0) continue
    context.drawImage(source, rect.x, rect.y, rect.width, rect.height)
  }
}

function drawVignette(context: CanvasRenderingContext2D, width: number, height: number): void {
  const gradient = context.createRadialGradient(
    width / 2,
    height / 2,
    Math.min(width, height) * 0.25,
    width / 2,
    height / 2,
    Math.hypot(width, height) * 0.62,
  )
  gradient.addColorStop(0, 'rgba(0, 0, 0, 0)')
  gradient.addColorStop(0.62, 'rgba(0, 0, 0, 0.22)')
  gradient.addColorStop(1, 'rgba(0, 0, 0, 0.66)')
  context.fillStyle = gradient
  context.fillRect(0, 0, width, height)
}

function loadImage(source: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const image = new Image()
    image.onload = () => resolve(image)
    image.onerror = () => reject(new Error('Unable to render icon'))
    image.src = source
  })
}

async function drawSvg(
  context: CanvasRenderingContext2D,
  svg: SVGSVGElement,
  rootRect: DOMRect,
): Promise<void> {
  const rect = relativeRect(svg, rootRect)
  const clone = svg.cloneNode(true) as SVGSVGElement
  clone.setAttribute('xmlns', 'http://www.w3.org/2000/svg')
  clone.setAttribute('width', String(Math.max(1, rect.width)))
  clone.setAttribute('height', String(Math.max(1, rect.height)))
  clone.setAttribute('color', window.getComputedStyle(svg).color)
  const source = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(new XMLSerializer().serializeToString(clone))}`
  try {
    const image = await loadImage(source)
    context.drawImage(image, rect.x, rect.y, rect.width, rect.height)
  } catch {
    // A missing decorative icon must not prevent exporting the visual itself.
  }
}

function drawBrandMark(context: CanvasRenderingContext2D, x: number, y: number): void {
  context.save()
  context.strokeStyle = 'rgba(226, 206, 153, 0.92)'
  context.lineWidth = 1
  for (const angle of [0, Math.PI / 3, Math.PI * 2 / 3]) {
    context.save()
    context.translate(x, y)
    context.rotate(angle)
    context.beginPath()
    context.ellipse(0, 0, 9, 3.5, 0, 0, Math.PI * 2)
    context.stroke()
    context.restore()
  }
  context.restore()
}

async function drawNavigation(context: CanvasRenderingContext2D, element: HTMLElement, rootRect: DOMRect): Promise<void> {
  const navigation = element.querySelector<HTMLElement>('.top-navigation')
  if (!navigation) return
  const rect = relativeRect(navigation, rootRect)
  const gradient = context.createLinearGradient(0, rect.y, 0, rect.y + rect.height)
  gradient.addColorStop(0, 'rgba(3, 4, 5, 0.86)')
  gradient.addColorStop(0.72, 'rgba(3, 4, 5, 0.28)')
  gradient.addColorStop(1, 'rgba(3, 4, 5, 0)')
  context.fillStyle = gradient
  context.fillRect(rect.x, rect.y, rect.width, rect.height)

  const brand = navigation.querySelector<HTMLElement>('.brand')
  if (brand) {
    const brandRect = relativeRect(brand, rootRect)
    drawBrandMark(context, brandRect.x + 11.5, brandRect.y + brandRect.height / 2)
    context.fillStyle = '#f2eee4'
    context.font = "600 13px 'Manrope', system-ui, sans-serif"
    context.textBaseline = 'middle'
    context.fillText('SoundWeave', brandRect.x + 35, brandRect.y + brandRect.height / 2)
  }

  for (const button of navigation.querySelectorAll<HTMLElement>('.icon-button')) {
    const buttonRect = relativeRect(button, rootRect)
    if (button.classList.contains('is-active')) {
      context.beginPath()
      context.arc(buttonRect.x + buttonRect.width / 2, buttonRect.y + buttonRect.height / 2, buttonRect.width / 2 - 1, 0, Math.PI * 2)
      context.fillStyle = 'rgba(228, 210, 169, 0.08)'
      context.fill()
      context.strokeStyle = 'rgba(223, 202, 153, 0.34)'
      context.stroke()
    }
    const svg = button.querySelector<SVGSVGElement>('svg')
    if (svg) await drawSvg(context, svg, rootRect)
  }
}

function drawTrackTitle(context: CanvasRenderingContext2D, element: HTMLElement, rootRect: DOMRect): void {
  const title = element.querySelector<HTMLElement>('.track-title')
  if (!title) return
  const rect = relativeRect(title, rootRect)
  const overline = title.querySelector<HTMLElement>('span')?.innerText ?? ''
  const name = title.querySelector<HTMLElement>('strong')?.innerText ?? ''
  context.textAlign = 'center'
  context.textBaseline = 'top'
  context.fillStyle = 'rgba(255, 255, 255, 0.3)'
  context.font = "8px 'Space Mono', monospace"
  context.fillText(overline, rect.x + rect.width / 2, rect.y)
  context.fillStyle = '#f2eee4'
  context.font = "500 12px 'Manrope', system-ui, sans-serif"
  context.fillText(name, rect.x + rect.width / 2, rect.y + 16)
  context.textAlign = 'start'
}

function drawControlPanel(context: CanvasRenderingContext2D, element: HTMLElement, rootRect: DOMRect): void {
  const panel = element.querySelector<HTMLElement>('.control-panel')
  if (!panel) return
  const rect = relativeRect(panel, rootRect)
  context.beginPath()
  context.roundRect(rect.x, rect.y, rect.width, rect.height, 18)
  context.fillStyle = 'rgba(9, 10, 11, 0.94)'
  context.fill()
  context.strokeStyle = 'rgba(235, 226, 207, 0.18)'
  context.stroke()

  const lines = panel.innerText.split('\n').map((line) => line.trim()).filter(Boolean).slice(0, 28)
  context.save()
  context.beginPath()
  context.rect(rect.x + 18, rect.y + 16, rect.width - 36, rect.height - 32)
  context.clip()
  context.fillStyle = 'rgba(242, 238, 228, 0.82)'
  context.font = "500 11px 'Manrope', system-ui, sans-serif"
  context.textBaseline = 'top'
  lines.forEach((line, index) => context.fillText(line.slice(0, 54), rect.x + 20, rect.y + 18 + index * 18))
  context.restore()
}

async function drawPlayControl(context: CanvasRenderingContext2D, element: HTMLElement, rootRect: DOMRect): Promise<void> {
  const button = element.querySelector<HTMLButtonElement>('.play-control')
  if (!button) return
  const rect = relativeRect(button, rootRect)
  const x = rect.x + rect.width / 2
  const y = rect.y + rect.height / 2
  const radius = Math.min(rect.width, rect.height) / 2
  const progress = Math.max(0, Math.min(1, Number.parseFloat(button.style.getPropertyValue('--play-progress')) / 100 || 0))

  context.lineWidth = 4
  context.strokeStyle = 'rgba(255, 255, 255, 0.12)'
  context.beginPath()
  context.arc(x, y, radius - 2, 0, Math.PI * 2)
  context.stroke()
  if (progress > 0) {
    context.strokeStyle = '#ddc283'
    context.beginPath()
    context.arc(x, y, radius - 2, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * progress)
    context.stroke()
  }
  context.fillStyle = 'rgba(8, 9, 10, 0.96)'
  context.beginPath()
  context.arc(x, y, radius - 5, 0, Math.PI * 2)
  context.fill()
  context.strokeStyle = 'rgba(246, 235, 209, 0.2)'
  context.beginPath()
  context.arc(x, y, radius - 9, 0, Math.PI * 2)
  context.stroke()

  const svg = button.querySelector<SVGSVGElement>('svg')
  if (svg) await drawSvg(context, svg, rootRect)
}

export async function downloadElementAsPng(element: HTMLElement, baseName: string): Promise<void> {
  const rootRect = element.getBoundingClientRect()
  const width = Math.max(1, Math.round(rootRect.width))
  const height = Math.max(1, Math.round(rootRect.height))
  const output = document.createElement('canvas')
  output.width = width
  output.height = height
  const context = output.getContext('2d')
  if (!context) throw new Error('当前浏览器无法创建截图画布')

  context.fillStyle = '#030405'
  context.fillRect(0, 0, width, height)
  drawSceneCanvases(context, element, rootRect)
  drawVignette(context, width, height)
  await drawNavigation(context, element, rootRect)
  drawTrackTitle(context, element, rootRect)
  drawControlPanel(context, element, rootRect)
  await drawPlayControl(context, element, rootRect)

  const blob = await new Promise<Blob>((resolve, reject) => {
    output.toBlob((value) => {
      if (value) resolve(value)
      else reject(new Error('当前浏览器无法生成截图文件'))
    }, 'image/png')
  })
  const url = URL.createObjectURL(blob)
  const anchor = document.createElement('a')
  anchor.href = url
  anchor.download = `${safeFileName(baseName)}.png`
  anchor.style.display = 'none'
  document.body.appendChild(anchor)
  anchor.click()
  anchor.remove()
  window.setTimeout(() => URL.revokeObjectURL(url), 1_000)
}
