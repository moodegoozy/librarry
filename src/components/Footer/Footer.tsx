import React from "react";
import { Link } from "react-router-dom";
import {
  MapPin,
  Phone,
  Mail,
  CreditCard,
  Truck,
  Shield,
  Headphones,
  HandCoins,
  Landmark,
} from "lucide-react";
import saudiEmblem from "../../assets/saudi-emblem.svg";
import madaLogo from "../../assets/payments/mada.svg";
import visaLogo from "../../assets/payments/visa.svg";
import mastercardLogo from "../../assets/payments/mastercard.svg";
import applePayLogo from "../../assets/payments/applepay.svg";
import tabbyLogo from "../../assets/payments/tabby.svg";
import tamaraLogo from "../../assets/payments/tamara.png";
import "./Footer.css";
import "./Footer.premium.css";

const COMMERCIAL_REGISTRATION = "7023717189";

// طرق الدفع المفعّلة فعلاً في صفحة الدفع (تاب تغطي مدى والبطاقات وآبل باي).
// لا نضيف شعار طريقة لا يقبلها المتجر حتى لا نضلّل العميل.
const PAYMENT_LOGOS = [
  { name: "مدى", logos: [{ src: madaLogo, height: 20 }] },
  {
    name: "فيزا وماستركارد",
    logos: [
      { src: visaLogo, height: 12 },
      { src: mastercardLogo, height: 22 },
    ],
  },
  { name: "Apple Pay", logos: [{ src: applePayLogo, height: 24 }] },
  { name: "تابي", logos: [{ src: tabbyLogo, height: 24 }] },
  { name: "تمارا", logos: [{ src: tamaraLogo, height: 24 }] },
];

const Footer: React.FC = () => {
  return (
    <footer className="footer">
      {/* Features */}
      <div className="footer-features">
        <div className="container">
          <div className="features-grid">
            <div className="feature-item">
              <Truck size={32} />
              <div>
                <h4>شحن سريع</h4>
                <p>توصيل لجميع المناطق</p>
              </div>
            </div>
            <div className="feature-item">
              <Shield size={32} />
              <div>
                <h4>ضمان شامل</h4>
                <p>ضمان على جميع المنتجات</p>
              </div>
            </div>
            <div className="feature-item">
              <CreditCard size={32} />
              <div>
                <h4>دفع آمن</h4>
                <p>طرق دفع متعددة</p>
              </div>
            </div>
            <div className="feature-item">
              <Headphones size={32} />
              <div>
                <h4>دعم 24/7</h4>
                <p>خدمة عملاء متميزة</p>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Main Footer */}
      <div className="footer-main">
        <div className="container">
          <div className="footer-grid">
            {/* About */}
            <div className="footer-section">
              <h3 className="footer-title">جبوري للإلكترونيات</h3>
              <p className="footer-about">
                متجرك الأول للإلكترونيات والأجهزة الذكية. نقدم لك أفضل المنتجات
                بأفضل الأسعار مع ضمان الجودة وخدمة ما بعد البيع.
              </p>
            </div>

            {/* Quick Links */}
            <div className="footer-section">
              <h3 className="footer-title">روابط سريعة</h3>
              <ul className="footer-links">
                <li>
                  <Link to="/about">من نحن</Link>
                </li>
                <li>
                  <Link to="/contact">اتصل بنا</Link>
                </li>
                <li>
                  <Link to="/faq">الأسئلة الشائعة</Link>
                </li>
                <li>
                  <Link to="/shipping">سياسة الشحن</Link>
                </li>
                <li>
                  <Link to="/returns">سياسة الإرجاع</Link>
                </li>
                <li>
                  <Link to="/privacy">سياسة الخصوصية</Link>
                </li>
              </ul>
            </div>

            {/* Categories */}
            <div className="footer-section">
              <h3 className="footer-title">التصنيفات</h3>
              <ul className="footer-links">
                <li>
                  <Link to="/products?category=phones">الجوالات</Link>
                </li>
                <li>
                  <Link to="/products?category=laptops">اللابتوبات</Link>
                </li>
                <li>
                  <Link to="/products?category=tvs">التلفزيونات</Link>
                </li>
                <li>
                  <Link to="/products?category=gaming">الألعاب</Link>
                </li>
                <li>
                  <Link to="/products?category=audio">السماعات</Link>
                </li>
                <li>
                  <Link to="/products?category=accessories">الإكسسوارات</Link>
                </li>
              </ul>
            </div>

            {/* Contact */}
            <div className="footer-section">
              <h3 className="footer-title">تواصل معنا</h3>
              <ul className="footer-contact">
                <li>
                  <MapPin size={18} />
                  <span>الرياض، المملكة العربية السعودية</span>
                </li>
                <li>
                  <Phone size={18} />
                  <span>0556122411</span>
                </li>
                <li>
                  <Mail size={18} />
                  <span>jaboor1994@gmail.com</span>
                </li>
              </ul>
            </div>
          </div>
        </div>
      </div>

      {/* Bottom Bar */}
      <div className="footer-bottom">
        <div className="container">
          <div className="footer-bottom-inner">
            <div className="legal-badge">
              <span className="legal-badge-icon">
                <img src={saudiEmblem} alt="" width={50} height={54} />
              </span>
              <div className="legal-badge-text">
                <span className="legal-badge-label">السجل التجاري</span>
                <span className="legal-badge-value">
                  {COMMERCIAL_REGISTRATION}
                </span>
              </div>
            </div>
            <p>
              © {new Date().getFullYear()} جبوري للإلكترونيات. جميع الحقوق
              محفوظة.
            </p>
          </div>

          <ul className="footer-payments" aria-label="طرق الدفع المتاحة">
            {PAYMENT_LOGOS.map((method) => (
              <li key={method.name} className="payment-pill" title={method.name}>
                {method.logos.map((logo, i) => (
                  <img
                    key={logo.src}
                    src={logo.src}
                    alt={i === 0 ? method.name : ""}
                    style={{ height: logo.height }}
                    loading="lazy"
                  />
                ))}
              </li>
            ))}
            <li className="payment-pill" title="الدفع عند الاستلام">
              <HandCoins size={24} color="#15803d" aria-label="الدفع عند الاستلام" />
            </li>
            <li className="payment-pill" title="التحويل البنكي">
              <Landmark size={22} color="#123a6b" aria-label="التحويل البنكي" />
            </li>
          </ul>
        </div>
      </div>
    </footer>
  );
};

export default Footer;
