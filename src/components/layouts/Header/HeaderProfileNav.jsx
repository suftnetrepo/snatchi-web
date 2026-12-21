import { Nav, NavItem } from 'react-bootstrap';
import Image from 'next/image';

function Render() {
  return (
    <Nav>
      <NavItem className="px-2">
        <div className="avatar position-relative">
          <Image sizes="32px" layout="fill" className="rounded-circle" src="/img/avatars/u1.jpg" alt="" />
        </div>
      </NavItem>
    </Nav>
  );
}

const HeaderProfileNav = () => {
  return <Render />;
};

export default HeaderProfileNav;
