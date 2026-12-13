import { buildDarwinDesktopMenu as shellMenu } from '../../../src/main/shell/enterprise-menu'

export * from '../../../src/main/shell/enterprise-menu'

// The upstream sales page is unrelated to this installation's enterprise.
export const buildDarwinDesktopMenu: typeof shellMenu = options => {
  const menu = shellMenu(options)
  const application = menu[0]
  if (application?.submenu) application.submenu = application.submenu.filter(item => item.click !== options.openEnterprise)
  return menu
}
